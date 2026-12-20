# # MARL Energy Policy Training v5b (Colab)
#
# Trains one PPO residual policy per building type in a faithful Python copy of
# the app's simulation, then exports a single JSON file the app loads in the
# browser (Training page).
#
# v5b = v5 + the app's REAL demand/solar curves (upload demand-profiles.json and
# solar-profiles.json next to the notebook — Colab: Files panel > Upload; both
# files live in `src/simulation/data/` in the repo).
#
# v5 = price-aware rule base + learned residual + 3 new observations + reward-vs-dollars frontier.
#   * BASE RULES: an 8-parameter price-aware controller (charge from grid off-peak, hold charge
#     through the day, discharge at peak, export/share surplus). Its parameters are optimized
#     here (CEM) and exported in the JSON, so the app only needs ~40 lines of code (marlV5.ts).
#   * RESIDUAL NET on top of the base (PPO actor-critic).
#   * OBS_DIM 12 -> 15: hours until next peak, today's cloud, remaining solar fraction of the day.
#   * LAMBDAS: for each lambda the base rules AND the net are trained on reward - lambda * grid dollars.
#     lambda=0 is reward-greedy; larger lambda keeps grid dollars down. The notebook prints the whole
#     frontier and (by default, in the optional final cell) ships the best-reward policy whose grid
#     cost is NOT above the app's old champion.
#   * Everything is judged against the app's ORIGINAL champion on held-out days, with 95% CIs.
#
# Runtime > Change runtime type > GPU, then Run all (~50-60 min with the defaults).

# %% 1. Setup
# !pip -q install torch numpy matplotlib
import math, json, time, copy
import numpy as np
import torch
import torch.nn as nn
import matplotlib.pyplot as plt

device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
print('Device:', device)

# ---------------- CONFIG ----------------
LAMBDAS = [0.0, 1.0, 2.5]   # extra dollar penalty on grid cost (reward-greedy ... dollar-aware); one full training run each
TRAIN_SEEDS = [0]           # seeds per lambda (add 1 for ~2x time, slightly better)
N_ITERS = 120               # PPO iterations per run
ENVS_FAITHFUL = 16          # parallel copies of the app's exact 5-building default cluster
ENVS_PER_SIZE = 12          # parallel randomized clusters per size
CLUSTER_SIZES = [3, 4, 5, 6, 7]
GAMMA, LAM = 0.995, 0.97
LR, CLIP, EPOCHS, MINIBATCH = 3e-4, 0.2, 6, 512
ENT_COEF, VF_COEF, MAX_GRAD, TARGET_KL = 0.001, 0.5, 0.5, 0.03
EVAL_EVERY = 5
PRACTICE_DAYS, HELDOUT_DAYS = 24, 60
RESIDUAL_BATT = 1.0         # max +-1.0 raw battery action added on top of the BASE RULES
RESIDUAL_PREF = 3.0         # max +-3 raw logit on export/share preferences
EXPORT_LOGIT, SHARE_LOGIT = 5.0, 3.0   # base-rule logits when a building has surplus
RATIO_CLIP = 0.95           # base battery kW / 20 is clipped to +-0.95 before atanh (leaves room for the residual)
CEM_ITERS, CEM_POP, CEM_ELITE = 18, 24, 5
CLOUD_PER_STEP = False      # False = faithful to the app's engine (cloud fixed per day)
REQUIRE_REAL_DATA = True    # the app uses real demand + solar curves: stop with an error if the JSON files are missing
# ----------------------------------------

OBS_DIM, ACT_DIM, HIDDEN = 15, 3, 64
DT_H = 0.25
STEPS_PER_DAY = 96
EP_STEPS = STEPS_PER_DAY * 2

BUILDING_TYPES = ['Commercial Office', 'Academic Building', 'Library', 'Residential/Hostel',
                  'Research Laboratory', 'Data Center', 'Gymnasium', 'Cafeteria', 'Workshop',
                  'Parking Garage', 'Mixed Use']
BUILDING_DEFAULTS = {
    'Commercial Office': (30, 60), 'Academic Building': (25, 50), 'Library': (20, 40),
    'Residential/Hostel': (35, 70), 'Research Laboratory': (30, 60), 'Data Center': (80, 160),
    'Gymnasium': (40, 80), 'Cafeteria': (25, 45), 'Workshop': (35, 70),
    'Parking Garage': (50, 90), 'Mixed Use': (45, 90),
}
BATT_EFF, BATT_MIN_PCT, MAX_BATT_POWER = 0.92, 20.0, 20.0
PRICE = {'off-peak': 0.08, 'normal': 0.12, 'peak': 0.28}
SHARE_LIMIT, GRID_IMPORT_LIMIT = 15.0, 20.0
REWARD_W = dict(solarUtilization=1.0, energySharing=0.8, gridImportCost=1.2,
                solarCurtailment=0.6, batteryDegradation=0.1, peakDemand=0.5, unmetDemand=2.0)

def solar_irradiance_factor(hour):
    if hour < 6 or hour > 18.5: return 0.0
    x = (hour - 12.5) / 6.5
    return max(0.0, min(1.0, math.exp(-2.5 * x * x)))

def price_tier(hour):
    if 0 <= hour < 6: return 'off-peak'
    if 17 <= hour < 21: return 'peak'
    return 'normal'

def demand_base(btype, hour):
    if btype == 'Commercial Office':
        if hour < 6 or hour > 20: base = 3
        elif 8 <= hour <= 18: base = 12 + math.sin((hour - 8) * 0.5) * 3
        else: base = 5
    elif btype == 'Academic Building':
        if hour < 7 or hour > 21: base = 2
        elif 8 <= hour <= 17: base = 10 + math.sin((hour - 8) * 0.6) * 4
        else: base = 4
    elif btype == 'Library':
        if hour < 7: base = 2
        elif 8 <= hour <= 22:
            base = 6 + math.sin((hour - 8) * 0.4) * 2
            if hour >= 18: base += 2
        else: base = 3
    elif btype == 'Residential/Hostel':
        if 6 <= hour <= 9: base = 11 + math.sin((hour - 6) * 1.0) * 2
        elif 10 <= hour <= 16: base = 5
        elif 18 <= hour <= 23: base = 13 + math.sin((hour - 18) * 0.7) * 3
        else: base = 4
    elif btype == 'Research Laboratory':
        if hour < 7 or hour > 20: base = 4
        else: base = 9 + math.sin((hour - 7) * 0.5) * 3 + math.cos(hour * 1.7) * 1.5
    elif btype == 'Data Center': base = 22 + math.sin(hour * 0.4) * 2
    elif btype == 'Gymnasium': base = 14 + math.sin(hour * 0.6) * 4 if 6 <= hour <= 22 else 3
    elif btype == 'Cafeteria': base = 11 + math.sin(hour * 0.8) * 3 if 7 <= hour <= 20 else 2
    elif btype == 'Workshop': base = 15 + math.sin(hour * 0.5) * 3 if 8 <= hour <= 18 else 3
    elif btype == 'Parking Garage': base = 8 + math.sin(hour * 0.4) * 2 if 7 <= hour <= 21 else 2
    elif btype == 'Mixed Use': base = 13 + math.sin(hour * 0.35) * 3 if 7 <= hour <= 22 else 5
    else: base = 6
    return base

# ---- REAL data, same logic as the app's engine: demand-profiles.json (UCI-derived)
#      and solar-profiles.json (ERA5). NOTE: the notebook reads the FIRST location
#      in solar-profiles.json (Chennai) and only the WEEKDAY demand curves — the
#      app's engine matches: default weather location Chennai, weekday profiles.
import os
def _find_file(names):
    for c in names:
        if os.path.exists(c): return c
    return None

_synthetic_demand = demand_base
def interp_hour(curve, hour):
    h0 = int(math.floor(hour)) % 24; h1 = (h0 + 1) % 24; frac = hour - math.floor(hour)
    return curve[h0] * (1 - frac) + curve[h1] * frac

_dp = _find_file(['demand-profiles.json', '../src/simulation/data/demand-profiles.json', 'src/simulation/data/demand-profiles.json'])
REAL_DEMAND = json.load(open(_dp))['profiles'] if _dp else {}
SYNTH_PEAK = {t: max(_synthetic_demand(t, h) for h in range(24)) for t in BUILDING_TYPES}

def demand_base(btype, hour):
    real = REAL_DEMAND.get(btype)
    if real is not None:
        curve = real['weekday']; peak = max(curve)
        if peak > 0: return interp_hour(curve, hour) * (SYNTH_PEAK.get(btype, peak) / peak)
    return _synthetic_demand(btype, hour)

_sp = _find_file(['solar-profiles.json', '../src/simulation/data/solar-profiles.json', 'src/simulation/data/solar-profiles.json'])
REAL_SOLAR_TYPICAL = None
if _sp:
    _locs = json.load(open(_sp)).get('locations', {})
    if _locs: REAL_SOLAR_TYPICAL = next(iter(_locs.values()))['typicalDay']

_bell_irradiance = solar_irradiance_factor
def solar_irradiance_factor(hour):
    if REAL_SOLAR_TYPICAL is not None:
        h0 = int(math.floor(hour)) % 24; h1 = (h0 + 1) % 24; frac = hour - math.floor(hour)
        wm2 = REAL_SOLAR_TYPICAL[h0] * (1 - frac) + REAL_SOLAR_TYPICAL[h1] * frac
        peak = max(REAL_SOLAR_TYPICAL)
        return max(0.0, min(1.0, wm2 / peak)) if peak > 0 else 0.0
    return _bell_irradiance(hour)

print(f'Real demand profiles: {sorted(REAL_DEMAND) or "NONE (synthetic shapes)"}')
print(f'Real solar curve    : {"loaded" if REAL_SOLAR_TYPICAL is not None else "NONE (bell curve)"}')
if REQUIRE_REAL_DATA and (not REAL_DEMAND or REAL_SOLAR_TYPICAL is None):
    raise RuntimeError('demand-profiles.json and/or solar-profiles.json not found. Upload both next to the notebook '
                       '(Colab: Files panel > Upload; they live in src/simulation/data/ in the repo), '
                       'or set REQUIRE_REAL_DATA = False to train on the synthetic curves.')

def cloud_vec(hour, seed, variability=0.15):
    """Vectorized copy of the app's cloud_cover_at (seed can be an array)."""
    slow = np.sin(seed * 2.7 + hour * 0.21)
    fast = np.sin(hour * 0.9 + seed * 1.3)
    base = 0.25 + slow * (0.15 + variability * 0.6) + fast * variability * 0.25
    return np.clip(base, 0.0, 1.0)

# Precomputed per-quarter-hour tables (time is identical across parallel envs)
HOURS = np.arange(STEPS_PER_DAY) * DT_H
IRR = np.array([solar_irradiance_factor(h) for h in HOURS])
BASE = np.array([[demand_base(t, h) for h in HOURS] for t in BUILDING_TYPES])   # (11, 96)
TIER_OF = [price_tier(h) for h in HOURS]
CAP_SOLAR_DEF = np.array([BUILDING_DEFAULTS[t][0] for t in BUILDING_TYPES], dtype=np.float64)
CAP_BATT_DEF = np.array([BUILDING_DEFAULTS[t][1] for t in BUILDING_TYPES], dtype=np.float64)
TYPE_IDX = {t: i for i, t in enumerate(BUILDING_TYPES)}
DEFAULT_CLUSTER = [TYPE_IDX[t] for t in ['Commercial Office', 'Academic Building', 'Library',
                                         'Residential/Hostel', 'Research Laboratory']]
REM_IRR = np.array([IRR[k:].sum() for k in range(STEPS_PER_DAY)]) / IRR.sum()   # fraction of today's irradiance still to come
print('Simulation constants loaded.')

# %% 2. Vectorized multi-agent environment (E parallel clusters of n buildings; same math as the app engine)
def _sig(x): return 1.0 / (1.0 + np.exp(-x))

class VecCluster:
    """mode='faithful': the app's default 5-building cluster (only the day's weather seed is random).
       mode='random'  : random building types, capacities x0.7-1.3, demand noise, start SOC (domain randomization)."""

    def __init__(self, E, n, mode='random', seed=0):
        self.E, self.n, self.mode = E, n, mode
        self.rng = np.random.default_rng(seed)
        self.ar = np.arange(E)
        if mode == 'faithful': assert n == 5

    def reset(self):
        E, n, rng = self.E, self.n, self.rng
        if self.mode == 'faithful':
            self.tidx = np.tile(np.array(DEFAULT_CLUSTER), (E, 1))
            self.cap_solar = CAP_SOLAR_DEF[self.tidx].copy()
            self.cap_batt = CAP_BATT_DEF[self.tidx].copy()
            self.dem_seed = np.full(E, 42.0)
            self.variab = np.full(E, 0.1)
            self.soc = self.cap_batt * (BATT_MIN_PCT / 100.0)
        else:
            self.tidx = np.stack([rng.permutation(len(BUILDING_TYPES))[:n] for _ in range(E)])
            self.cap_solar = CAP_SOLAR_DEF[self.tidx] * rng.uniform(0.7, 1.3, (E, n))
            self.cap_batt = CAP_BATT_DEF[self.tidx] * rng.uniform(0.7, 1.3, (E, n))
            self.dem_seed = rng.integers(0, 1000, E).astype(np.float64)
            self.variab = rng.uniform(0.05, 0.25, E)
            self.soc = self.cap_batt * rng.uniform(0.2, 0.8, (E, n))
        self.day_seed = rng.integers(0, 1000, E).astype(np.float64)
        self.day_count, self.hour, self.step_idx = 1, 0.0, 0
        self.cloud = cloud_vec(0.0, self.day_seed)
        self.stats = {k: np.zeros(E) for k in ['solar_used', 'solar_curtailed', 'shared', 'grid_import',
                                              'grid_cost', 'battery_throughput', 'unmet', 'peak_import']}
        self._refresh()
        return self.obs()

    def _refresh(self):
        sod = int(round(self.hour / DT_H)) % STEPS_PER_DAY
        mult = 1.0 - self.cloud * 0.7
        self.solar = np.minimum(self.cap_solar * IRR[sod] * mult[:, None], self.cap_solar)
        base = BASE[self.tidx, sod]
        seeds = self.dem_seed[:, None] + self.day_count + np.arange(self.n)[None, :]
        noise = np.sin(seeds * 11.3 + self.hour * 2.1) * self.variab[:, None]
        self.demand = np.maximum(0.5, np.maximum(1.0, base * (1 + noise)))
        self.surplus = self.solar - self.demand
        self.tier = TIER_OF[sod]
        self.grid_price = PRICE[self.tier]

    def obs(self):
        E, n = self.E, self.n
        cs = self.cap_solar
        capc = np.maximum(1, cs)
        o = np.zeros((E, n, OBS_DIM), dtype=np.float32)
        h = self.hour
        o[..., 0] = h / 24
        o[..., 1] = math.sin(2 * math.pi * h / 24)
        o[..., 2] = math.cos(2 * math.pi * h / 24)
        o[..., 3] = np.minimum(1, self.solar / capc)
        o[..., 4] = np.minimum(1, self.demand / capc)
        o[..., 5] = self.soc / self.cap_batt
        o[..., 6] = self.grid_price / 0.28
        o[..., 7] = np.clip(self.surplus / capc, -1, 1)
        avg_cap = cs.mean(1, keepdims=True)
        ref = np.maximum(1, avg_cap * (n - 1) + cs)
        o[..., 8] = np.minimum(1, self.solar.sum(1, keepdims=True) / ref)
        o[..., 9] = np.minimum(1, self.demand.sum(1, keepdims=True) / ref)
        nb = (self.surplus.sum(1, keepdims=True) - self.surplus) / (n - 1)
        o[..., 10] = np.clip(nb / np.maximum(1, avg_cap), -1, 1)
        o[..., 11] = np.minimum(1, np.maximum(0, self.surplus) / SHARE_LIMIT)
        o[..., 12] = ((17.0 - h) % 24.0) / 24.0                     # hours until next peak starts (0 during peak)
        o[..., 13] = self.cloud[:, None]                             # today's cloud cover
        o[..., 14] = REM_IRR[int(round(h / DT_H)) % STEPS_PER_DAY]   # remaining solar fraction of the day
        return o

    def step(self, actions):
        """actions (E,n,3) raw outputs. Returns obs, reward_orig, reward_train, done.
        reward_train == reward_orig minus the constant solar-production term (identical gradients, less variance)."""
        E, n, ar = self.E, self.n, self.ar
        actions = np.asarray(actions, dtype=np.float64)
        bat = np.tanh(actions[..., 0]) * MAX_BATT_POWER
        exp_pref = _sig(actions[..., 1])
        share_pref = _sig(actions[..., 2])
        surplus, solar, demand = self.surplus, self.solar, self.demand

        # --- energy sharing (largest surplus*pref sender first -> largest-deficit neighbor) ---
        shared_in = np.zeros((E, n)); shared_out = np.zeros((E, n)); committed = np.zeros((E, n))
        order = np.argsort(-(share_pref * np.maximum(0, surplus)), axis=1, kind='stable')
        for k in range(n):
            i = order[:, k]
            sp, su = share_pref[ar, i], surplus[ar, i]
            deficits = np.maximum(0, -surplus) - shared_in
            deficits[ar, i] = 0
            j = np.argmax(deficits, axis=1)
            dj = deficits[ar, j]
            amount = np.minimum(np.minimum(su, dj), SHARE_LIMIT)
            amount = np.minimum(amount, np.maximum(0, su) - committed[ar, i]) * sp
            ok = (sp > 0.2) & (su > 0.1) & (dj > 0.1) & (amount > 0.1)
            amt = np.where(ok, amount, 0.0)
            shared_out[ar, i] += amt
            shared_in[ar, j] += amt
            committed[ar, i] += amt

        # --- battery + grid ---
        charge = np.zeros((E, n)); discharge = np.zeros((E, n))
        grid_import = np.zeros((E, n)); grid_export = np.zeros((E, n)); unmet = np.zeros((E, n))
        min_soc = self.cap_batt * (BATT_MIN_PCT / 100.0)
        residual = (np.maximum(0, solar - shared_out) - np.maximum(0, demand - shared_in)) * DT_H
        max_import_e = GRID_IMPORT_LIMIT * DT_H
        for i in range(n):
            rate, res = bat[:, i], residual[:, i]
            cb, soc = self.cap_batt[:, i], self.soc[:, i]
            pos = res >= 0
            surplus_e = np.where(pos, res, 0.0)
            deficit_e = np.where(pos, 0.0, -res)
            rp, rn = np.maximum(rate, 0), np.maximum(-rate, 0)
            space = cb - soc
            s_chg = np.minimum(np.minimum(rp * DT_H, space), surplus_e * BATT_EFF)
            s_chg = np.where(pos & (rate > 0) & (s_chg > 0), s_chg, 0.0)
            drawn = np.minimum(rn * DT_H, soc - min_soc[:, i])
            drawn = np.where((rate < 0) & (drawn > 0), drawn, 0.0)
            headroom = np.maximum(0, max_import_e - deficit_e)
            d_chg = np.minimum(np.minimum(rp * DT_H, space), headroom * BATT_EFF)
            d_chg = np.where((~pos) & (rate > 0) & (d_chg > 0), d_chg, 0.0)
            stored = s_chg + d_chg
            self.soc[:, i] = np.minimum(cb, soc + stored) - drawn
            charge[:, i], discharge[:, i] = stored / DT_H, drawn / DT_H
            surplus_after = np.where(pos, surplus_e - s_chg / BATT_EFF + drawn * BATT_EFF, 0.0)
            deficit_after = np.where(~pos, deficit_e - drawn * BATT_EFF + d_chg / BATT_EFF, 0.0)
            grid_export[:, i] = np.where(pos & (exp_pref[:, i] > 0.3),
                                         np.maximum(0, np.minimum(exp_pref[:, i] * res, surplus_after)) / DT_H, 0.0)
            imp = np.where(~pos, np.minimum(np.maximum(0, deficit_after), max_import_e), 0.0)
            grid_import[:, i] = imp / DT_H
            unmet[:, i] = np.where(~pos, np.maximum(0, deficit_after - imp), 0.0) / DT_H

        # --- solar utilization, reward ---
        demand_served = np.maximum(0, demand - shared_in - grid_import)
        used = demand_served + charge + shared_out + grid_export
        solar_util = np.maximum(0, np.minimum(solar, used))
        curtailed = np.maximum(0, solar - solar_util)
        w = REWARD_W
        r_solar = solar_util * w['solarUtilization'] * DT_H
        r_share = shared_out * w['energySharing'] * DT_H
        r_cost = grid_import * self.grid_price * w['gridImportCost'] * DT_H
        r_curt = curtailed * w['solarCurtailment'] * DT_H
        cyc = np.abs(charge) + np.abs(discharge)
        r_deg = cyc * w['batteryDegradation'] * DT_H * 0.01
        r_peak = grid_import * w['peakDemand'] * DT_H if self.tier == 'peak' else np.zeros((E, n))
        r_unmet = unmet * w['unmetDemand'] * DT_H
        r_orig = r_solar + r_share - r_cost - r_curt - r_deg - r_peak - r_unmet
        r_train = r_orig - solar * w['solarUtilization'] * DT_H   # removes exogenous constant, keeps all gradients
        st = self.stats
        st['solar_used'] += solar_util.sum(1) * DT_H
        st['solar_curtailed'] += curtailed.sum(1) * DT_H
        st['shared'] += shared_out.sum(1) * DT_H
        st['grid_import'] += grid_import.sum(1) * DT_H
        st['grid_cost'] += (grid_import * self.grid_price).sum(1) * DT_H
        st['battery_throughput'] += cyc.sum(1) * DT_H
        st['unmet'] += unmet.sum(1) * DT_H
        if self.tier == 'peak': st['peak_import'] += grid_import.sum(1) * DT_H
        self.last_cost = grid_import * self.grid_price * DT_H      # dollars per agent this step

        # --- advance time ---
        self.hour += DT_H
        if self.hour >= 24:
            self.hour -= 24
            self.day_count += 1
            self.cloud = cloud_vec(12.0, self.day_seed + self.day_count * 7)
        elif CLOUD_PER_STEP:
            seed = self.day_seed if self.day_count == 1 else self.day_seed + self.day_count * 7
            self.cloud = cloud_vec(self.hour, seed)
        self._refresh()
        done = self.step_idx >= EP_STEPS - 1
        self.step_idx += 1
        return self.obs(), r_orig, r_train, done

def champion(env):
    """The app's rule-based baseline, vectorized. Returns raw actions (E,n,3)."""
    s = env.surplus
    soc_pct = env.soc / env.cap_batt * 100
    pos, neg = s > 0.1, s < -0.1
    can_c, can_d = soc_pct < 100, soc_pct > 20
    a = np.zeros((env.E, env.n, ACT_DIM), dtype=np.float64)
    a[..., 0] = (np.where(pos & can_c, np.minimum(s, 10) / MAX_BATT_POWER, 0.0)
                 + np.where(neg & can_d, -np.minimum(-s, 10) / MAX_BATT_POWER, 0.0))
    a[..., 1] = np.where(pos & ~can_c, 4.0, 0.0)
    return a

def compose(champ, u):
    """champion raw action + bounded residual from the net (u = raw net output)."""
    a = champ.copy()
    a[..., 0] += RESIDUAL_BATT * np.tanh(u[..., 0])
    a[..., 1] += RESIDUAL_PREF * np.tanh(u[..., 1])
    a[..., 2] += RESIDUAL_PREF * np.tanh(u[..., 2])
    return a

# %% 2b. Price-aware BASE RULES (8 parameters) + CEM optimizer.  numpy only, mirrored in the app by marlV5.ts
BASE_NAMES = ['cmax', 'socMax', 'dmax', 'resMorning', 'resAfternoon', 'resEvening', 'tgtOffpeak', 'gridCharge']
BASE_LO = np.array([0.0, 0.5, 0.1, 0.2, 0.2, 0.2, 0.2, 0.0])
BASE_HI = np.array([0.6, 1.0, 1.0, 0.95, 0.95, 0.95, 1.0, 0.6])
BASE_INIT = np.array([0.05, 0.8, 0.587, 0.473, 0.473, 0.226, 0.856, 0.065])

def base_rules(env, P):
    """cmax: max solar-surplus charge rate (C-rate)   socMax: stop charging from solar above this SOC
       dmax: max discharge rate (C-rate)               resMorning/resAfternoon/resEvening: SOC reserve kept in normal tier
       (before 12h / 12-17h / after 17h)               tgtOffpeak, gridCharge: off-peak grid charging target SOC and C-rate.
       Peak tier: discharge down to 20% SOC. Surplus: export + share at high logits."""
    cmax, soc_max, dmax, res_a, res_b, res_e, tgt_off, gc = [float(x) for x in P]
    cap = env.cap_batt; s_ = env.surplus; sp = env.soc / cap; h = env.hour
    pos, neg = s_ > 0.1, s_ < -0.1
    kw = np.where(pos & (sp < soc_max), np.minimum(s_, cmax * cap), 0.0)
    if env.tier == 'peak':
        kw = kw - np.where(neg & (sp > 0.2), np.minimum(-s_, dmax * cap), 0.0)
    elif env.tier == 'normal':
        res = res_a if h < 12 else (res_b if h < 17 else res_e)
        kw = kw - np.where(neg & (sp > res), np.minimum(-s_, dmax * cap), 0.0)
    else:
        kw = kw + np.where(sp < tgt_off, gc * cap, 0.0)
    a = np.zeros((env.E, env.n, ACT_DIM))
    a[..., 0] = np.arctanh(np.clip(kw / MAX_BATT_POWER, -RATIO_CLIP, RATIO_CLIP))
    a[..., 1] = np.where(pos, EXPORT_LOGIT, 0.0)
    a[..., 2] = np.where(pos, SHARE_LOGIT, 0.0)
    return a

def make_base_fn(P):
    P = np.array(P, dtype=np.float64)
    return lambda env: base_rules(env, P)

def run_episode(env, act_fn):
    obs = env.reset(); done = False
    total = np.zeros(env.E)
    while not done:
        obs, r, _, done = env.step(act_fn(env, obs))
        total += r.sum(1)
    return total, {k: v.copy() for k, v in env.stats.items()}


CEM_SCEN = [('faithful', 5, 16, 501, 0.5), ('random', 3, 8, 502, 1/6), ('random', 5, 8, 503, 1/6), ('random', 7, 8, 504, 1/6)]
def base_objective(P, lam):
    """reward - lam*grid dollars of the rules alone (fresh envs with fixed seeds -> common random numbers)."""
    fn = make_base_fn(P); tot = 0.0
    for mode, n, E, seed, w in CEM_SCEN:
        r, st = run_episode(VecCluster(E, n, mode, seed), lambda env, obs: fn(env))
        tot += w * float((r - lam * st['grid_cost']).mean())
    return tot

def optimize_base(lam, seed=0):
    rng = np.random.default_rng(seed)
    mu, sd = BASE_INIT.copy(), (BASE_HI - BASE_LO) / 4
    best_sc, best_p = -1e18, BASE_INIT.copy()
    t0 = time.time()
    for it in range(CEM_ITERS):
        pop = np.clip(rng.normal(mu, sd, (CEM_POP, len(mu))), BASE_LO, BASE_HI); pop[0] = mu
        sc = np.array([base_objective(p, lam) for p in pop])
        el = pop[np.argsort(-sc)[:CEM_ELITE]]
        mu = 0.3 * mu + 0.7 * el.mean(0); sd = np.maximum(el.std(0), 0.01 * (BASE_HI - BASE_LO))
        if sc.max() > best_sc: best_sc, best_p = float(sc.max()), pop[int(sc.argmax())].copy()
    print(f'  [lambda {lam}] rule parameters optimized in {(time.time()-t0)/60:.1f} min: '
          + ', '.join(f'{k}={v:.3f}' for k, v in zip(BASE_NAMES, best_p)))
    return best_p

# %% 3. Actor-critic network (one per building type). Zero-init mean => residual == 0 => exactly the champion at start.
class ActorCritic(nn.Module):
    def __init__(self):
        super().__init__()
        self.body = nn.Sequential(nn.Linear(OBS_DIM, HIDDEN), nn.Tanh(), nn.Linear(HIDDEN, HIDDEN), nn.Tanh())
        self.mean = nn.Linear(HIDDEN, ACT_DIM)
        self.value = nn.Linear(HIDDEN, 1)
        self.log_std = nn.Parameter(torch.tensor([-1.0, -1.6, -1.6]))   # smaller noise on the wide-range logits
        nn.init.zeros_(self.mean.weight); nn.init.zeros_(self.mean.bias)

    def forward(self, x):
        h = self.body(x)
        mu = self.mean(h)
        ls = self.log_std.clamp(-3.0, 0.5).expand_as(mu)
        return mu, ls, self.value(h).squeeze(-1)

def new_nets(dev):
    return {t: ActorCritic().to(dev) for t in range(len(BUILDING_TYPES))}

def sample_actions(nets_cpu, flat_obs, tflat, deterministic):
    x = torch.from_numpy(flat_obs)
    N = len(flat_obs)
    u = np.zeros((N, ACT_DIM), np.float32); lp = np.zeros(N, np.float32); val = np.zeros(N, np.float32)
    with torch.no_grad():
        for t in np.unique(tflat):
            cols = np.where(tflat == t)[0]
            mu, ls, v = nets_cpu[int(t)](x[cols])
            if deterministic:
                a = mu; logp = torch.zeros(len(cols))
            else:
                std = ls.exp()
                a = mu + std * torch.randn_like(mu)
                logp = torch.distributions.Normal(mu, std).log_prob(a).sum(-1)
            u[cols], lp[cols], val[cols] = a.numpy(), logp.numpy(), v.numpy()
    return u, lp, val

def det_policy(nets_cpu, base_fn=None):
    base_fn = base_fn or champion
    def fn(env, obs):
        u, _, _ = sample_actions(nets_cpu, obs.reshape(-1, OBS_DIM), env.tidx.reshape(-1), True)
        return compose(base_fn(env), u.reshape(env.E, env.n, ACT_DIM))
    return fn

def champion_policy(env, obs):
    return champion(env)

# %% 4. Evaluation helpers
def make_suite(seed_base, days):
    return [('faithful(app default)', VecCluster(days, 5, 'faithful', seed_base + 1)),
            ('random 3 bldgs', VecCluster(days, 3, 'random', seed_base + 2)),
            ('random 5 bldgs', VecCluster(days, 5, 'random', seed_base + 3)),
            ('random 7 bldgs', VecCluster(days, 7, 'random', seed_base + 4))]

def eval_suite(act_fn, seed_base, days):
    return {name: run_episode(env, act_fn) for name, env in make_suite(seed_base, days)}

def base_only(base_fn):
    return lambda env, obs: base_fn(env)

_PRACTICE_REF = None
def practice_score(nets_cpu, base_fn, lam):
    """Paired score vs the app's ORIGINAL champion on practice days: delta reward - lam * delta grid dollars.
    50% app-default cluster, 50% randomized clusters. nets_cpu=None scores the base rules alone."""
    global _PRACTICE_REF
    if _PRACTICE_REF is None:
        _PRACTICE_REF = eval_suite(champion_policy, 1000, PRACTICE_DAYS)
    fn = base_only(base_fn) if nets_cpu is None else det_policy(nets_cpu, base_fn)
    tr = eval_suite(fn, 1000, PRACTICE_DAYS)
    d = {k: float(np.mean(tr[k][0] - _PRACTICE_REF[k][0]) - lam * np.mean(tr[k][1]['grid_cost'] - _PRACTICE_REF[k][1]['grid_cost']))
         for k in tr}
    names = list(d)
    return 0.5 * d[names[0]] + 0.5 * float(np.mean([d[k] for k in names[1:]])), d

# %% 5. PPO machinery
def discounted(rew, gamma):
    out = np.zeros_like(rew); run = np.zeros(rew.shape[1])
    for t in reversed(range(rew.shape[0])):
        run = rew[t] + gamma * run; out[t] = run
    return out

def calibrate_reward_scale(envs, base_fn, lam):
    """One base-rules rollout -> scale so discounted returns have unit std (keeps the critic well-conditioned)."""
    rewards = []
    for v in envs: v.reset()
    for _ in range(EP_STEPS):
        step_r = []
        for v in envs:
            _, _, rt, _ = v.step(base_fn(v)); step_r.append((rt - lam * v.last_cost).reshape(-1))
        rewards.append(np.concatenate(step_r))
    ret = discounted(np.array(rewards), GAMMA)
    return float(1.0 / (ret.std() + 1e-8))

def collect(envs, nets_cpu, reward_scale, base_fn, lam):
    obs_l = [v.reset() for v in envs]
    tflat = np.concatenate([v.tidx.reshape(-1) for v in envs])
    K, T = len(tflat), EP_STEPS
    O = np.zeros((T, K, OBS_DIM), np.float32); U = np.zeros((T, K, ACT_DIM), np.float32)
    LP = np.zeros((T, K), np.float32); V = np.zeros((T, K), np.float32); R = np.zeros((T, K), np.float32)
    orig_total = [np.zeros(v.E) for v in envs]
    for s_ in range(T):
        flat = np.concatenate([o.reshape(-1, OBS_DIM) for o in obs_l])
        u, lp, val = sample_actions(nets_cpu, flat, tflat, False)
        O[s_], U[s_], LP[s_], V[s_] = flat, u, lp, val
        off, new_obs, rr = 0, [], []
        for vi, v in enumerate(envs):
            m = v.E * v.n
            acts = compose(base_fn(v), u[off:off + m].reshape(v.E, v.n, ACT_DIM)); off += m
            o2, r_orig, r_train, done = v.step(acts)
            new_obs.append(o2); rr.append((r_train - lam * v.last_cost).reshape(-1)); orig_total[vi] += r_orig.sum(1)
        R[s_] = np.concatenate(rr) * reward_scale
        obs_l = new_obs
    flat = np.concatenate([o.reshape(-1, OBS_DIM) for o in obs_l])
    _, _, last_v = sample_actions(nets_cpu, flat, tflat, True)   # bootstrap: episode end is a time-limit, not a real terminal
    adv = np.zeros((T, K), np.float32); last = np.zeros(K, np.float32)
    for t in reversed(range(T)):
        nv = V[t + 1] if t + 1 < T else last_v
        delta = R[t] + GAMMA * nv - V[t]
        last = delta + GAMMA * LAM * last
        adv[t] = last
    ret = adv + V
    type_cols = {int(t): np.where(tflat == t)[0] for t in np.unique(tflat)}
    return dict(O=O, U=U, LP=LP, ADV=adv, RET=ret, type_cols=type_cols), orig_total

def ppo_update(nets, opts, B, lr):
    kls = []
    for t, cols in B['type_cols'].items():
        N = len(cols) * EP_STEPS
        if N < 256: continue
        net, opt = nets[t], opts[t]
        for g in opt.param_groups: g['lr'] = lr
        O = torch.from_numpy(B['O'][:, cols].reshape(-1, OBS_DIM)).to(device)
        U = torch.from_numpy(B['U'][:, cols].reshape(-1, ACT_DIM)).to(device)
        LP = torch.from_numpy(B['LP'][:, cols].reshape(-1)).to(device)
        A = B['ADV'][:, cols].reshape(-1); A = (A - A.mean()) / (A.std() + 1e-8)
        A = torch.from_numpy(A.astype(np.float32)).to(device)
        RT = torch.from_numpy(B['RET'][:, cols].reshape(-1)).to(device)
        for _ in range(EPOCHS):
            perm = torch.randperm(N, device=device)
            kl = 0.0
            for s in range(0, N, MINIBATCH):
                idx = perm[s:s + MINIBATCH]
                mu, ls, v = net(O[idx])
                dist = torch.distributions.Normal(mu, ls.exp())
                nlp = dist.log_prob(U[idx]).sum(-1)
                ratio = (nlp - LP[idx]).exp()
                s1, s2 = ratio * A[idx], torch.clamp(ratio, 1 - CLIP, 1 + CLIP) * A[idx]
                loss = (-torch.min(s1, s2).mean() + VF_COEF * (v - RT[idx]).pow(2).mean()
                        - ENT_COEF * dist.entropy().sum(-1).mean())
                opt.zero_grad(); loss.backward()
                nn.utils.clip_grad_norm_(net.parameters(), MAX_GRAD)
                opt.step()
                with torch.no_grad(): kl = float(((ratio - 1) - (nlp - LP[idx])).mean())
            kls.append(kl)
            if kl > 1.5 * TARGET_KL: break
    return float(np.mean(kls)) if kls else 0.0

def snapshot(nets):
    return {t: {k: v.detach().cpu().clone() for k, v in n.state_dict().items()} for t, n in nets.items()}

def train_one_seed(seed, base_fn, lam):
    torch.manual_seed(seed); np.random.seed(seed)
    nets = new_nets(device)
    nets_cpu = new_nets('cpu')
    opts = {t: torch.optim.Adam(n.parameters(), lr=LR) for t, n in nets.items()}
    envs = [VecCluster(ENVS_FAITHFUL, 5, 'faithful', seed * 100 + 1)]
    envs += [VecCluster(ENVS_PER_SIZE, n, 'random', seed * 100 + 10 + k) for k, n in enumerate(CLUSTER_SIZES)]
    reward_scale = calibrate_reward_scale(envs, base_fn, lam)
    for t in nets: nets_cpu[t].load_state_dict(nets[t].state_dict())
    sc0, _ = practice_score(nets_cpu, base_fn, lam)
    print(f'[lambda {lam} | seed {seed}] reward scale {reward_scale:.3f}; iteration 0 (rules only) practice score {sc0:+.2f}')
    best_score, best_state, curve = sc0, snapshot(nets), [(0, sc0)]
    t0 = time.time()
    for it in range(1, N_ITERS + 1):
        for t in nets: nets_cpu[t].load_state_dict(nets[t].state_dict())
        B, orig = collect(envs, nets_cpu, reward_scale, base_fn, lam)
        lr = LR * (1 - 0.9 * (it - 1) / N_ITERS)
        kl = ppo_update(nets, opts, B, lr)
        if it % EVAL_EVERY == 0 or it == N_ITERS:
            for t in nets: nets_cpu[t].load_state_dict(nets[t].state_dict())
            score, _ = practice_score(nets_cpu, base_fn, lam)
            curve.append((it, score))
            mark = ''
            if score > best_score:
                best_score, best_state, mark = score, snapshot(nets), '  <- new best'
            print(f'[lambda {lam} | seed {seed}] it {it:>3}/{N_ITERS}  train(faithful) reward/ep {np.mean(orig[0]):7.1f}  '
                  f'practice score {score:+7.2f}  kl {kl:.4f}  {(time.time()-t0)/60:4.1f} min{mark}')
    return best_state, best_score, curve

# %% 6. Train: for each lambda -> optimize the rule base (CEM) -> train the residual net on top
RESULTS = []
for lam in LAMBDAS:
    print(f'\n===== lambda = {lam} =====')
    P = optimize_base(lam)
    base_fn = make_base_fn(P)
    runs = sorted([train_one_seed(sd, base_fn, lam) for sd in TRAIN_SEEDS], key=lambda r: -r[1])
    state, score, curve = runs[0]
    RESULTS.append(dict(lam=lam, P=P, base_fn=base_fn, state=state, score=score, curve=curve))
    print(f'[lambda {lam}] best practice score {score:+.2f}')

plt.figure(figsize=(9, 4))
for R in RESULTS: plt.plot([c[0] for c in R['curve']], [c[1] for c in R['curve']], label=f"lambda {R['lam']}")
plt.axhline(0, color='k', lw=0.8); plt.title('Practice score vs original champion (reward - lambda*dollars)')
plt.xlabel('PPO iteration'); plt.ylabel('score'); plt.legend(); plt.grid(alpha=0.3); plt.show()

# %% 7. Held-out evaluation of every candidate vs the app's ORIGINAL champion (different days than practice)
FN = 'faithful(app default)'
print(f'\nEvaluating on {HELDOUT_DAYS} held-out days per scenario (identical days for all policies)...')
REF = eval_suite(champion_policy, 9000, HELDOUT_DAYS)
ref_cost = float(REF[FN][1]['grid_cost'].mean())
CANDS = []
for R in RESULTS:
    nets_c = new_nets('cpu')
    for t in nets_c: nets_c[t].load_state_dict(R['state'][t])
    CANDS.append(dict(name=f"rules only   lam={R['lam']}", R=R, kind='rules', nets=None,
                      res=eval_suite(base_only(R['base_fn']), 9000, HELDOUT_DAYS)))
    CANDS.append(dict(name=f"rules + net  lam={R['lam']}", R=R, kind='net', nets=nets_c,
                      res=eval_suite(det_policy(nets_c, R['base_fn']), 9000, HELDOUT_DAYS)))

def metrics(res):
    d = res[FN][0] - REF[FN][0]
    se = d.std(ddof=1) / math.sqrt(len(d)); st = res[FN][1]
    return dict(dr=float(d.mean()), lo=float(d.mean() - 1.96 * se), hi=float(d.mean() + 1.96 * se),
                cost=float(st['grid_cost'].mean()), peak=float(st['peak_import'].mean()),
                curt=float(st['solar_curtailed'].mean()), shared=float(st['shared'].mean()),
                rand=[float(np.mean(res[k][0] - REF[k][0])) for k in res if k != FN])
for c in CANDS: c['m'] = metrics(c['res'])

print(f'\n{"candidate":<22}{"reward diff":>12}{"  95% CI":>20}{"grid $":>9}{"vs champ":>10}{"peak kWh":>10}{"curt kWh":>10}   random 3/5/7 diff')
print(f'{"original champion":<22}{0.0:>12.1f}{"":>20}{ref_cost:>9.2f}{0.0:>+10.2f}{REF[FN][1]["peak_import"].mean():>10.1f}{REF[FN][1]["solar_curtailed"].mean():>10.1f}')
for c in CANDS:
    m = c['m']
    print(f'{c["name"]:<22}{m["dr"]:>+12.1f}   [{m["lo"]:+7.1f},{m["hi"]:+7.1f}]{m["cost"]:>9.2f}{m["cost"]-ref_cost:>+10.2f}'
          f'{m["peak"]:>10.1f}{m["curt"]:>10.1f}   ' + ' / '.join(f'{x:+.0f}' for x in m['rand']))

eligible = [c for c in CANDS if c['m']['lo'] > 0 and all(x > 0 for x in c['m']['rand'])]
cheap = [c for c in eligible if c['m']['cost'] <= ref_cost]
if cheap:
    CHOSEN, why = max(cheap, key=lambda c: c['m']['dr']), 'best reward among candidates whose grid cost is not above the original champion'
elif eligible:
    CHOSEN, why = max(eligible, key=lambda c: c['m']['dr']), 'WARNING: best reward, but no candidate kept grid dollars at/below the champion'
else:
    CHOSEN, why = None, 'no candidate was significantly better on every scenario -> exporting the original champion rules with zero residual'
print('\nChosen:', CHOSEN['name'] if CHOSEN else 'original champion (fallback)', '|', why)

plt.figure(figsize=(7, 5))
plt.scatter([ref_cost], [0], c='k', s=80, label='original champion')
for c in CANDS:
    plt.scatter([c['m']['cost']], [c['m']['dr']], marker='o' if c['kind'] == 'net' else 's', s=70, label=c['name'])
plt.axvline(ref_cost, color='gray', ls='--', lw=0.8); plt.axhline(0, color='gray', ls='--', lw=0.8)
plt.xlabel('grid cost $ per 2-day episode (lower is better)'); plt.ylabel('reward gain vs champion')
plt.title('Reward vs dollars frontier (held-out, app-default cluster)'); plt.grid(alpha=0.3)
plt.legend(fontsize=7, loc='best'); plt.show()

# %% 8. Export to the app's JSON format (marl-energy-v3: obsDim 15 + base rule parameters)
def export_policy(net):
    sd = {k: v.detach().cpu() for k, v in net.state_dict().items()}
    m = lambda x: np.asarray(x, dtype=float).tolist()
    return {'w1': m(sd['body.0.weight']), 'b1': m(sd['body.0.bias']),
            'w2': m(sd['body.2.weight']), 'b2': m(sd['body.2.bias']),
            'w3': m(sd['mean.weight']),   'b3': m(sd['mean.bias'])}

if CHOSEN is None:
    export_nets = new_nets('cpu'); ev = (REF[FN], REF[FN])
    base_rules_json = {'type': 'legacy'}
else:
    export_nets = CHOSEN['nets'] if CHOSEN['kind'] == 'net' else new_nets('cpu')   # fresh nets: zero mean layer == no residual
    ev = (REF[FN], CHOSEN['res'][FN])
    base_rules_json = {'type': 'price-aware', 'params': {k: float(v) for k, v in zip(BASE_NAMES, CHOSEN['R']['P'])},
                       'exportLogit': EXPORT_LOGIT, 'shareLogit': SHARE_LOGIT, 'ratioClip': RATIO_CLIP}
model_file = {
    'format': 'marl-energy-v3',
    'createdAt': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
    'obsDim': OBS_DIM, 'actDim': ACT_DIM,
    'residualBatt': RESIDUAL_BATT, 'residualPref': RESIDUAL_PREF,
    'baseRules': base_rules_json,
    'remainingSolar': [float(x) for x in REM_IRR],      # fraction of the day's solar still to come, per quarter-hour (obs 14)
    'dataSource': {'realDemandTypes': sorted(REAL_DEMAND), 'realSolar': REAL_SOLAR_TYPICAL is not None},
    'policies': {BUILDING_TYPES[t]: export_policy(net) for t, net in export_nets.items()},
    'eval': {
        BUILDING_TYPES[t]: {
            'reward': float(ev[1][0].mean()), 'baselineReward': float(ev[0][0].mean()),
            'cost': float(ev[1][1]['grid_cost'].mean()), 'baselineCost': float(ev[0][1]['grid_cost'].mean()),
            'solarUtilization': 0.0, 'baselineSolarUtilization': 0.0,
            'energyShared': float(ev[1][1]['shared'].mean()), 'renewableShare': 0.0,
        } for t in export_nets
    },
    'trainedSteps': int(len(LAMBDAS) * len(TRAIN_SEEDS) * N_ITERS * EP_STEPS * (ENVS_FAITHFUL + ENVS_PER_SIZE * len(CLUSTER_SIZES))),
}
with open('marl_model.json', 'w') as f:
    json.dump(model_file, f)
print(f'\nExported marl_model.json ({len(json.dumps(model_file))/1024:.0f} KB), {len(export_nets)} policies, base rules: {base_rules_json["type"]}')
print('The app must use marlV5.ts (15 observations + base rules + residual). Old v2 models are not compatible.')
try:
    from google.colab import files
    files.download('marl_model.json')
except Exception as e:
    print('Download skipped (not in Colab):', e)

# %% 9. OPTIONAL: pick a specific candidate instead of the automatic safe choice.
# The auto-export in section 8 ships the best candidate whose grid cost is NOT above
# the original champion. To export a different one (e.g. the higher-reward "rules + net"
# variant that buys slightly more grid power), set PICK_LAM / PICK_KIND below and run
# this cell last — it overwrites marl_model.json with your pick.
PICK_LAM = 1.0    # lambda of the candidate to export (must be in LAMBDAS)
PICK_KIND = 'net' # 'net' = rules + learned residual, 'rules' = optimized rules alone

_pick = [c for c in CANDS if c['R']['lam'] == PICK_LAM and c['kind'] == PICK_KIND]
assert _pick, f'candidate lam={PICK_LAM} kind={PICK_KIND} not found'
PICK = _pick[0]
export_nets = PICK['nets'] if PICK['kind'] == 'net' else new_nets('cpu')
ev = (REF[FN], PICK['res'][FN])
base_rules_json = {'type': 'price-aware', 'params': {k: float(v) for k, v in zip(BASE_NAMES, PICK['R']['P'])},
                   'exportLogit': EXPORT_LOGIT, 'shareLogit': SHARE_LOGIT, 'ratioClip': RATIO_CLIP}
model_file = {
    'format': 'marl-energy-v3',
    'createdAt': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
    'obsDim': OBS_DIM, 'actDim': ACT_DIM,
    'residualBatt': RESIDUAL_BATT, 'residualPref': RESIDUAL_PREF,
    'baseRules': base_rules_json,
    'remainingSolar': [float(x) for x in REM_IRR],
    'dataSource': {'realDemandTypes': sorted(REAL_DEMAND), 'realSolar': REAL_SOLAR_TYPICAL is not None},
    'policies': {BUILDING_TYPES[t]: export_policy(net) for t, net in export_nets.items()},
    'eval': {
        BUILDING_TYPES[t]: {
            'reward': float(ev[1][0].mean()), 'baselineReward': float(ev[0][0].mean()),
            'cost': float(ev[1][1]['grid_cost'].mean()), 'baselineCost': float(ev[0][1]['grid_cost'].mean()),
            'solarUtilization': 0.0, 'baselineSolarUtilization': 0.0,
            'energyShared': float(ev[1][1]['shared'].mean()), 'renewableShare': 0.0,
        } for t in export_nets
    },
    'trainedSteps': int(len(LAMBDAS) * len(TRAIN_SEEDS) * N_ITERS * EP_STEPS * (ENVS_FAITHFUL + ENVS_PER_SIZE * len(CLUSTER_SIZES))),
}
with open('marl_model.json', 'w') as f:
    json.dump(model_file, f)
m = PICK['m']
print(f'\nRe-exported marl_model.json: {PICK["name"]} (reward {m["dr"]:+.1f} vs champion, '
      f'grid $ {m["cost"]:.2f} vs {ref_cost:.2f})')
try:
    from google.colab import files
    files.download('marl_model.json')
except Exception as e:
    print('Download skipped (not in Colab):', e)
