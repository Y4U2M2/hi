# # MARL Energy Policy Training (Colab)
#
# Trains one PPO policy per building type in a faithful Python copy of the app's
# simulation, then exports a single JSON file the app loads in the browser.
#
# **How to use:** open in Colab, Runtime > Change runtime type > GPU, Runtime >
# Run all. At the end, download `marl_model.json` and upload it on the app's
# Training page. The environment below mirrors the app exactly: solar bell curve
# (peak 12.5h), cloud sine model, solar multiplier 1 - 0.7*cloud, battery
# efficiency 0.92 with 20% floor and 20 kW rates, prices 0.08/0.12/0.28
# (peak 17-21, off-peak 0-6), 15 kW sharing cap, 20 kW grid cap, 15-min steps,
# and the app's reward formula.

# %% 1. Setup
# !pip -q install torch numpy matplotlib
import math, json, time
import numpy as np
import torch
import torch.nn as nn
import matplotlib.pyplot as plt

device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
print('Device:', device)

OBS_DIM, ACT_DIM = 12, 3
HIDDEN = 64
DT_H = 0.25
STEPS_PER_DAY = 96

BUILDING_TYPES = ['Commercial Office', 'Academic Building', 'Library', 'Residential/Hostel',
                  'Research Laboratory', 'Data Center', 'Gymnasium', 'Cafeteria', 'Workshop',
                  'Parking Garage', 'Mixed Use']
BUILDING_DEFAULTS = {
    'Commercial Office': (30, 60), 'Academic Building': (25, 50), 'Library': (20, 40),
    'Residential/Hostel': (35, 70), 'Research Laboratory': (30, 60), 'Data Center': (80, 160),
    'Gymnasium': (40, 80), 'Cafeteria': (25, 45), 'Workshop': (35, 70),
    'Parking Garage': (50, 90), 'Mixed Use': (45, 90),
}
BATT_EFF = 0.92
BATT_MIN_PCT = 20.0
MAX_BATT_POWER = 20.0
# Residual policy: the net outputs a correction on top of the champion rules'
# raw action, bounded so the rules always dominate. tanh-squashed by the env.
RESIDUAL_BATT = 0.25   # max ±0.25 raw battery action (~±5 kW around champion)
RESIDUAL_PREF = 0.5    # max ±0.5 raw logit on export/share preferences
PRICE = {'off-peak': 0.08, 'normal': 0.12, 'peak': 0.28}
SHARE_LIMIT = 15.0
GRID_IMPORT_LIMIT = 20.0
REWARD_W = dict(solarUtilization=1.0, energySharing=0.8, gridImportCost=1.2,
                solarCurtailment=0.6, batteryDegradation=0.1, peakDemand=0.5, unmetDemand=2.0)

def solar_irradiance_factor(hour):
    if hour < 6 or hour > 18.5: return 0.0
    x = (hour - 12.5) / 6.5
    return max(0.0, min(1.0, math.exp(-2.5 * x * x)))

def cloud_cover_at(hour, day_seed, variability=0.15):
    slow = math.sin(day_seed * 2.7 + hour * 0.21)
    fast = math.sin(hour * 0.9 + day_seed * 1.3)
    base = 0.25 + slow * (0.15 + variability * 0.6) + fast * variability * 0.25
    return max(0.0, min(1.0, base))

def solar_multiplier_from_cloud(cloud):
    return 1 - cloud * 0.7

def price_tier(hour):
    if 0 <= hour < 6: return 'off-peak'
    if 17 <= hour < 21: return 'peak'
    return 'normal'

def demand_profile(btype, hour, variability, seed):
    # Real UCI-derived curves first (loaded from the app's data folder);
    # fall back to the synthetic shapes when a type has no real profile.
    real = REAL_DEMAND.get(btype)
    if real is not None:
        curve = real['weekday']
        peak = max(curve)
        synth_peak = SYNTH_PEAK.get(btype, peak)
        base = interp_hour(curve, hour) * (synth_peak / peak)
    else:
        base = synthetic_demand(btype, hour)
    noise = math.sin(seed * 11.3 + hour * 2.1) * variability
    return max(1.0, base * (1 + noise))

def interp_hour(curve, hour):
    h0 = int(math.floor(hour)) % 24
    h1 = (h0 + 1) % 24
    frac = hour - math.floor(hour)
    return curve[h0] * (1 - frac) + curve[h1] * frac

def synthetic_demand(btype, hour):
    if btype == 'Commercial Office':
        if hour < 6 or hour > 20: return 3
        if 8 <= hour <= 18: return 12 + math.sin((hour - 8) * 0.5) * 3
        return 5
    if btype == 'Academic Building':
        if hour < 7 or hour > 21: return 2
        if 8 <= hour <= 17: return 10 + math.sin((hour - 8) * 0.6) * 4
        return 4
    if btype == 'Library':
        if hour < 7: return 2
        if 8 <= hour <= 22:
            b = 6 + math.sin((hour - 8) * 0.4) * 2
            return b + 2 if hour >= 18 else b
        return 3
    if btype == 'Residential/Hostel':
        if 6 <= hour <= 9: return 11 + math.sin((hour - 6) * 1.0) * 2
        if 10 <= hour <= 16: return 5
        if 18 <= hour <= 23: return 13 + math.sin((hour - 18) * 0.7) * 3
        return 4
    if btype == 'Research Laboratory':
        if hour < 7 or hour > 20: return 4
        return 9 + math.sin((hour - 7) * 0.5) * 3 + math.cos(hour * 1.7) * 1.5
    if btype == 'Data Center': return 22 + math.sin(hour * 0.4) * 2
    if btype == 'Gymnasium': return 14 + math.sin(hour * 0.6) * 4 if 6 <= hour <= 22 else 3
    if btype == 'Cafeteria': return 11 + math.sin(hour * 0.8) * 3 if 7 <= hour <= 20 else 2
    if btype == 'Workshop': return 15 + math.sin(hour * 0.5) * 3 if 8 <= hour <= 18 else 3
    if btype == 'Parking Garage': return 8 + math.sin(hour * 0.4) * 2 if 7 <= hour <= 21 else 2
    if btype == 'Mixed Use': return 13 + math.sin(hour * 0.35) * 3 if 7 <= hour <= 22 else 5
    return 6

def _load_real_demand():
    """Load src/simulation/data/demand-profiles.json when present (Colab: upload it
    alongside the notebook, or fetch it from the repo). Returns {} when absent."""
    import os, json as _json
    for candidate in ['demand-profiles.json', '../src/simulation/data/demand-profiles.json',
                      'src/simulation/data/demand-profiles.json']:
        if os.path.exists(candidate):
            with open(candidate) as f:
                data = _json.load(f)
            return data['profiles']
    return {}

REAL_DEMAND = _load_real_demand()

SYNTH_PEAK = {t: max(synthetic_demand(t, h) for h in range(24)) for t in BUILDING_TYPES}

def solar_irradiance_factor(hour):
    # Real ERA5 typical-day curve when available (normalized 0-1); bell curve otherwise.
    if REAL_SOLAR_TYPICAL is not None:
        h0 = int(math.floor(hour)) % 24
        h1 = (h0 + 1) % 24
        frac = hour - math.floor(hour)
        wm2 = REAL_SOLAR_TYPICAL[h0] * (1 - frac) + REAL_SOLAR_TYPICAL[h1] * frac
        peak = max(REAL_SOLAR_TYPICAL)
        return max(0.0, min(1.0, wm2 / peak)) if peak > 0 else 0.0
    if hour < 6 or hour > 18.5: return 0.0
    x = (hour - 12.5) / 6.5
    return max(0.0, min(1.0, math.exp(-2.5 * x * x)))

REAL_SOLAR_TYPICAL = None

def _load_real_solar():
    import os, json as _json
    for candidate in ['solar-profiles.json', '../src/simulation/data/solar-profiles.json',
                      'src/simulation/data/solar-profiles.json']:
        if os.path.exists(candidate):
            with open(candidate) as f:
                data = _json.load(f)
            locs = data.get('locations', {})
            if locs:
                first = next(iter(locs.values()))
                return first['typicalDay']
    return None

REAL_SOLAR_TYPICAL = _load_real_solar()

print('Simulation constants loaded — these mirror src/simulation/config.ts exactly.')

# %% 2. Multi-agent environment (faithful copy of the app engine)
class ClusterEnv:
    """Multi-building environment matching the app's engine step() math."""

    def __init__(self, cluster_types=None, seed=42):
        self.types = cluster_types or ['Commercial Office', 'Academic Building', 'Library',
                                       'Residential/Hostel', 'Research Laboratory']
        self.n = len(self.types)
        self.rng = np.random.default_rng(seed)
        self.cap_solar = np.array([BUILDING_DEFAULTS[t][0] for t in self.types], dtype=np.float64)
        self.cap_batt = np.array([BUILDING_DEFAULTS[t][1] for t in self.types], dtype=np.float64)

    def reset(self, day_seed=None):
        self.day_count = 1
        self.day_seed = day_seed if day_seed is not None else float(self.rng.integers(0, 1000))
        self.hour = 0.0
        self.step_idx = 0
        self.cloud = cloud_cover_at(0, self.day_seed)
        self.soc = self.cap_batt * (BATT_MIN_PCT / 100.0)
        self.shared_in = np.zeros(self.n)
        self.shared_out = np.zeros(self.n)
        self.stats = dict(solar_used=0.0, solar_curtailed=0.0, shared=0.0,
                          grid_import=0.0, grid_cost=0.0, battery_throughput=0.0, unmet=0.0)
        self._refresh_weather_and_loads()
        return self._obs()

    def _refresh_weather_and_loads(self):
        irr = solar_irradiance_factor(self.hour)
        mult = solar_multiplier_from_cloud(self.cloud)
        self.solar = np.minimum(self.cap_solar * irr * mult, self.cap_solar)
        self.demand = np.array([
            max(0.5, demand_profile(t, self.hour, 0.1, 42 + self.day_count + i))
            for i, t in enumerate(self.types)])
        self.surplus = self.solar - self.demand
        tier = price_tier(self.hour)
        self.price_tier = tier
        self.grid_price = PRICE[tier]

    def _obs(self):
        obs = np.zeros((self.n, OBS_DIM), dtype=np.float32)
        avg_cap = float(self.cap_solar.mean())
        cluster_renew = float(self.solar.sum())
        cluster_demand = float(self.demand.sum())
        for i in range(self.n):
            others = [j for j in range(self.n) if j != i]
            nb_mean = float(self.surplus[others].mean()) if others else 0.0
            cluster_ref = avg_cap * (self.n - 1) + self.cap_solar[i]
            obs[i] = [
                self.hour / 24,
                math.sin(2 * math.pi * self.hour / 24),
                math.cos(2 * math.pi * self.hour / 24),
                min(1, self.solar[i] / max(1, self.cap_solar[i])),
                min(1, self.demand[i] / max(1, self.cap_solar[i])),
                self.soc[i] / self.cap_batt[i],
                self.grid_price / 0.28,
                max(-1, min(1, self.surplus[i] / max(1, self.cap_solar[i]))),
                min(1, cluster_renew / max(1, cluster_ref)),
                min(1, cluster_demand / max(1, cluster_ref)),
                max(-1, min(1, nb_mean / max(1, avg_cap))),
                min(1, max(0, self.surplus[i]) / SHARE_LIMIT),
            ]
        return obs

    def step(self, actions):
        """actions: (n, 3) raw network outputs. Battery = tanh(a0)*20 kW
        (positive charge, negative discharge); export pref = sig(a1); share
        pref = sig(a2) toward the largest-deficit neighbor. Sharing is settled
        before battery/grid math, exactly like the app's engine."""
        n = self.n
        bat = np.tanh(actions[:, 0]) * MAX_BATT_POWER
        exp_pref = 1 / (1 + np.exp(-actions[:, 1]))
        share_pref = 1 / (1 + np.exp(-actions[:, 2]))

        # --- energy sharing (sender surplus -> largest-deficit neighbor) ---
        self.shared_in[:] = 0; self.shared_out[:] = 0
        committed = np.zeros(n)
        order = np.argsort(-np.array([share_pref[i] * max(0, self.surplus[i]) for i in range(n)]))
        for i in order:
            if share_pref[i] <= 0.2 or self.surplus[i] <= 0.1: continue
            deficits = np.maximum(0, -self.surplus) - self.shared_in
            deficits[i] = 0
            j = int(np.argmax(deficits))
            if deficits[j] <= 0.1: continue
            amount = min(self.surplus[i], deficits[j], SHARE_LIMIT,
                         max(0, self.surplus[i]) - committed[i]) * share_pref[i]
            if amount > 0.1:
                self.shared_out[i] += amount
                self.shared_in[j] += amount
                committed[i] += amount

        # --- battery + grid (mirrors applyAction) ---
        charge_power = np.zeros(n)
        discharge_power = np.zeros(n)
        grid_import = np.zeros(n)
        grid_export = np.zeros(n)
        min_soc = self.cap_batt * (BATT_MIN_PCT / 100.0)
        solar_e = np.maximum(0, self.solar - self.shared_out) * DT_H
        demand_e = np.maximum(0, self.demand - self.shared_in) * DT_H
        residual = solar_e - demand_e
        max_import_e = GRID_IMPORT_LIMIT * DT_H
        for i in range(n):
            rate = bat[i]
            if residual[i] >= 0:
                surplus_e = residual[i]
                if rate > 0:
                    space = self.cap_batt[i] - self.soc[i]
                    stored = min(min(rate * DT_H, space), surplus_e * BATT_EFF)
                    if stored > 0:
                        self.soc[i] = min(self.cap_batt[i], self.soc[i] + stored)
                        charge_power[i] = stored / DT_H
                        surplus_e -= stored / BATT_EFF
                if rate < 0:
                    drawn = min(-rate * DT_H, self.soc[i] - min_soc[i])
                    if drawn > 0:
                        self.soc[i] -= drawn
                        discharge_power[i] = drawn / DT_H
                        surplus_e += drawn * BATT_EFF
                if exp_pref[i] > 0.3:
                    grid_export[i] = max(0, min(exp_pref[i] * residual[i], surplus_e)) / DT_H
            else:
                deficit_e = -residual[i]
                if rate < 0:
                    drawn = min(-rate * DT_H, self.soc[i] - min_soc[i])
                    if drawn > 0:
                        self.soc[i] -= drawn
                        discharge_power[i] = drawn / DT_H
                        deficit_e -= drawn * BATT_EFF
                elif rate > 0:
                    space = self.cap_batt[i] - self.soc[i]
                    import_headroom = max(0, max_import_e - deficit_e)
                    stored = min(min(rate * DT_H, space), import_headroom * BATT_EFF)
                    if stored > 0:
                        self.soc[i] = min(self.cap_batt[i], self.soc[i] + stored)
                        charge_power[i] = stored / DT_H
                        deficit_e += stored / BATT_EFF
                imp = min(max(0, deficit_e), max_import_e)
                grid_import[i] = imp / DT_H
                unmet = max(0, deficit_e - imp) / DT_H
                if unmet > 0: self._unmet = getattr(self, '_unmet', np.zeros(n)); self._unmet[i] = unmet

        # --- solar utilization / curtailment (after sharing) ---
        demand_served = np.maximum(0, self.demand - self.shared_in - grid_import)
        used = demand_served + charge_power + self.shared_out + grid_export
        solar_utilized = np.maximum(0, np.minimum(self.solar, used))
        solar_curtailed = np.maximum(0, self.solar - solar_utilized)

        # --- reward (mirrors calculateReward) ---
        w = REWARD_W
        unmet = getattr(self, '_unmet', np.zeros(n))
        r_solar = solar_utilized * w['solarUtilization'] * DT_H
        r_share = self.shared_out * w['energySharing'] * DT_H
        r_cost = grid_import * self.grid_price * w['gridImportCost'] * DT_H
        r_curt = solar_curtailed * w['solarCurtailment'] * DT_H
        cyc = np.abs(charge_power) + np.abs(discharge_power)
        r_deg = cyc * w['batteryDegradation'] * DT_H * 0.01
        r_peak = grid_import * w['peakDemand'] * DT_H if self.price_tier == 'peak' else np.zeros(n)
        r_unmet = unmet * w['unmetDemand'] * DT_H
        rewards = r_solar + r_share - r_cost - r_curt - r_deg - r_peak - r_unmet
        st = self.stats
        st['solar_used'] += float(solar_utilized.sum()) * DT_H
        st['solar_curtailed'] += float(solar_curtailed.sum()) * DT_H
        st['shared'] += float(self.shared_out.sum()) * DT_H
        st['grid_import'] += float(grid_import.sum()) * DT_H
        st['grid_cost'] += float((grid_import * self.grid_price).sum()) * DT_H
        st['battery_throughput'] += float(cyc.sum()) * DT_H
        st['unmet'] += float(unmet.sum()) * DT_H
        self._unmet = np.zeros(n)

        # --- advance time ---
        self.hour += DT_H
        if self.hour >= 24:
            self.hour -= 24
            self.day_count += 1
            self.cloud = cloud_cover_at(12, self.day_seed + self.day_count * 7)
        self._refresh_weather_and_loads()
        done = self.step_idx >= STEPS_PER_DAY * 2 - 1  # 2-day episodes
        self.step_idx += 1
        return self._obs(), rewards.astype(np.float32), done

# %% 3. PPO policy network (one per building type)
class PolicyNet(nn.Module):
    def __init__(self):
        super().__init__()
        self.body = nn.Sequential(nn.Linear(OBS_DIM, HIDDEN), nn.Tanh(),
                                  nn.Linear(HIDDEN, HIDDEN), nn.Tanh())
        self.mean = nn.Linear(HIDDEN, ACT_DIM)
        # Zero-init the correction output: day one behavior is EXACTLY the
        # champion rules (residual = 0), so training can only climb from par.
        nn.init.zeros_(self.mean.weight)
        nn.init.zeros_(self.mean.bias)
        self.log_std = nn.Parameter(torch.full((ACT_DIM,), -1.5))

    def forward(self, x):
        h = self.body(x)
        return self.mean(h), self.log_std.expand_as(self.mean(h))

    def act(self, obs_np):
        with torch.no_grad():
            mu, ls = self.forward(torch.tensor(obs_np, dtype=torch.float32, device=device))
            std = ls.exp()
            dist = torch.distributions.Normal(mu, std)
            a = dist.sample()
            logp = dist.log_prob(a).sum(-1)
        return a.cpu().numpy(), logp.cpu().numpy()

def discount_returns(rewards_2d, gamma=0.99):
    """Discount along time (axis 0) independently for each agent column.
    rewards_2d: (T, K) — one column per agent sharing this policy. Discounting
    across agents (flattening first) would treat another building's reward as a
    future timestep and corrupt the learning signal."""
    out = np.zeros_like(rewards_2d, dtype=np.float32)
    for k in range(rewards_2d.shape[1]):
        running = 0.0
        for t in reversed(range(rewards_2d.shape[0])):
            running = rewards_2d[t, k] + gamma * running
            out[t, k] = running
    return out

def train_policy(env, agent_indices, episodes=1200, lr=3e-4, clip=0.2, epochs=4, verbose=True, qualify_every=50, qualify_days=5):
    """Train residual corrections on top of the champion baseline rules.
    The net outputs a bounded adjustment (RESIDUAL_BATT / RESIDUAL_PREF) added to
    the champion's raw action, so zero net influence == champion behavior exactly.
    Keeps a best-snapshot checkpoint: every qualify_every episodes the residual
    policy plays a qualification match vs the pure champion on fixed practice
    days, and the best margin is restored at the end."""
    # One net per distinct building type among the agents
    type_of_agent = {i: env.types[i] for i in agent_indices}
    agents_of_type = {}
    for i in agent_indices: agents_of_type.setdefault(type_of_agent[i], []).append(i)
    nets = {t: PolicyNet().to(device) for t in agents_of_type}
    opts = {t: torch.optim.Adam(nets[t].parameters(), lr=lr) for t in agents_of_type}
    history = []
    practice_rng = np.random.default_rng(777)
    practice_seeds = [float(practice_rng.integers(0, 10000)) for _ in range(qualify_days)]
    best_margin, best_state = -float('inf'), None

    for ep in range(episodes):
        obs = env.reset()
        buf = {t: dict(obs=[], act=[], logp=[], rew=[]) for t in agents_of_type}
        done = False
        ep_reward = 0.0
        while not done:
            # Champion's raw move for this exact moment, then bounded net corrections
            champ = baseline_cluster_actions(env, obs)
            u_all = np.zeros((env.n, ACT_DIM), dtype=np.float32)
            logps = np.zeros(env.n)
            for t, idxs in agents_of_type.items():
                u, lp = nets[t].act(obs[idxs])
                for k, i in enumerate(idxs):
                    u_all[i], logps[i] = u[k], lp[k]
            acts = np.zeros((env.n, ACT_DIM), dtype=np.float32)
            acts[:, 0] = champ[:, 0] + RESIDUAL_BATT * np.tanh(u_all[:, 0])
            acts[:, 1] = champ[:, 1] + RESIDUAL_PREF * np.tanh(u_all[:, 1])
            acts[:, 2] = champ[:, 2] + RESIDUAL_PREF * np.tanh(u_all[:, 2])
            next_obs, rewards, done = env.step(acts)
            # Training-only shaping: a small toll on correction magnitude, so the
            # default is "do no harm" and a correction must earn its keep.
            rewards = rewards - 0.02 * (np.tanh(u_all) ** 2).sum(axis=1)
            ep_reward += float(rewards.sum())
            for t, idxs in agents_of_type.items():
                buf[t]['obs'].append(obs[idxs])
                buf[t]['act'].append(u_all[idxs])   # PPO learns the correction output u
                buf[t]['logp'].append(logps[idxs])
                buf[t]['rew'].append(rewards[idxs])
            obs = next_obs
        history.append(ep_reward)

        for t, idxs in agents_of_type.items():
            O = np.concatenate(buf[t]['obs']); A = np.concatenate(buf[t]['act'])
            L = np.concatenate(buf[t]['logp'])
            R = np.concatenate(buf[t]['rew'])
            T_steps, n_agents = len(buf[t]['rew']), len(idxs)
            ret = discount_returns(R.reshape(T_steps, n_agents))
            ret = ((ret - ret.mean()) / (ret.std() + 1e-8)).reshape(-1)
            O_t = torch.tensor(O, dtype=torch.float32, device=device)
            A_t = torch.tensor(A, dtype=torch.float32, device=device)
            L_t = torch.tensor(L, dtype=torch.float32, device=device)
            R_t = torch.tensor(ret, dtype=torch.float32, device=device)
            for _ in range(epochs):
                mu, ls = nets[t](O_t)
                dist = torch.distributions.Normal(mu, ls.exp())
                new_logp = dist.log_prob(A_t).sum(-1)
                ratio = (new_logp - L_t).exp()
                s1 = ratio * R_t
                s2 = torch.clamp(ratio, 1 - clip, 1 + clip) * R_t
                loss = -torch.min(s1, s2).mean() - 0.003 * dist.entropy().mean()
                opts[t].zero_grad(); loss.backward(); opts[t].step()
        frac = ep / max(1, episodes - 1)
        if frac >= 0.75:
            scale = 1.0 - 0.8 * (frac - 0.75) / 0.25
            for o in opts.values():
                for g in o.param_groups: g['lr'] = lr * scale
        if qualify_every and (ep + 1) % qualify_every == 0:
            det = deterministic_type_actions(nets)
            b_avg = np.mean([run_episode(env, baseline_cluster_actions, day_seed=s)[0] for s in practice_seeds])
            t_avg = np.mean([run_episode(env, det, day_seed=s)[0] for s in practice_seeds])
            margin = float(t_avg - b_avg)
            marker = ''
            if margin > best_margin:
                best_margin = margin
                best_state = {t: {k: v.detach().cpu().clone() for k, v in nets[t].state_dict().items()} for t in nets}
                marker = '  <- new best, checkpoint saved'
            if verbose:
                print(f'  episode {ep+1}/{episodes}  cluster reward/ep {ep_reward:8.1f}   residual vs pure champion on practice days: {margin:+9.1f}{marker}')
    if best_state is not None:
        for t in nets:
            nets[t].load_state_dict({k: v.to(device) for k, v in best_state[t].items()})
        if verbose:
            print(f'  restored best checkpoint (margin {best_margin:+.1f} vs pure champion on practice days)')
    return nets, history

# %% 4. Baseline policy (app's rule-based MARL stand-in) for comparison
def baseline_cluster_actions(env, obs):
    acts = np.zeros((env.n, ACT_DIM), dtype=np.float32)
    for i in range(env.n):
        surplus = env.surplus[i]
        soc_pct = env.soc[i] / env.cap_batt[i] * 100
        can_charge, can_discharge = soc_pct < 100, soc_pct > 20
        if surplus > 0.1:
            if can_charge: acts[i, 0] = min(surplus, 10) / MAX_BATT_POWER  # charge
            else: acts[i, 1] = 4.0  # export everything (logit for sig -> ~0.98)
        elif surplus < -0.1:
            if can_discharge: acts[i, 0] = -min(-surplus, 10) / MAX_BATT_POWER
            # else: import happens automatically
    return acts

def deterministic_type_actions(nets):
    """Residual acting with deterministic corrections (tanh of the mean) —
    matches how the app runs exported weights. Champion move + bounded correction."""
    def fn(env, obs):
        champ = baseline_cluster_actions(env, obs)
        acts = np.zeros((env.n, ACT_DIM), dtype=np.float32)
        seen = {}
        for i, t in enumerate(env.types):
            if t not in seen:
                seen[t] = nets[t]
            with torch.no_grad():
                mu, _ = seen[t].forward(torch.tensor(obs[i:i+1], dtype=torch.float32, device=device))
            u = mu[0].cpu().numpy()
            acts[i, 0] = champ[i, 0] + RESIDUAL_BATT * np.tanh(u[0])
            acts[i, 1] = champ[i, 1] + RESIDUAL_PREF * np.tanh(u[1])
            acts[i, 2] = champ[i, 2] + RESIDUAL_PREF * np.tanh(u[2])
        return acts
    return fn

def run_episode(env, act_fn, day_seed=None):
    """Returns (cluster reward, ingredient totals for the episode)."""
    obs = env.reset(day_seed=day_seed)
    done = False
    total_reward = 0.0
    while not done:
        a = act_fn(env, obs)
        obs, r, done = env.step(a)
        total_reward += float(r.sum())
    return total_reward, dict(env.stats)

# %% 5. Train (this is the long step — about 30-45 min on GPU)
PPO_EPISODES = 1200

env = ClusterEnv()
print(f'Training residual corrections on top of the baseline rules ({PPO_EPISODES} episodes, best-snapshot checkpointing)…')
nets, history = train_policy(env, agent_indices=list(range(5)), episodes=PPO_EPISODES)

plt.figure(figsize=(9, 4))
plt.plot(history)
plt.title('Cluster reward per episode')
plt.xlabel('Episode'); plt.ylabel('Reward')
plt.grid(alpha=0.3)
plt.show()

# %% 6. Evaluate trained policies vs the baseline rules
print('Evaluating over 20 random days (identical days for both policies)…')
baseline_scores, trained_scores = [], []
baseline_ings, trained_ings = [], []
eval_env = ClusterEnv()
eval_rng = np.random.default_rng(2026)
for day in range(20):
    seed = float(eval_rng.integers(0, 10000))
    b_r, b_st = run_episode(eval_env, baseline_cluster_actions, day_seed=seed)
    t_r, t_st = run_episode(eval_env, deterministic_type_actions(nets), day_seed=seed)
    baseline_scores.append(b_r); baseline_ings.append(b_st)
    trained_scores.append(t_r); trained_ings.append(t_st)
    print(f'  day {day+1:>2}/20   baseline {b_r:8.1f}   trained {t_r:8.1f}')

print(f'Baseline rules : {np.mean(baseline_scores):8.1f} avg reward/episode')
print(f'Trained MARL   : {np.mean(trained_scores):8.1f} avg reward/episode')
print(f'Improvement    : {100*(np.mean(trained_scores)/max(1e-9, np.mean(baseline_scores))-1):+.1f}%')

def avg_ingredient(rows, key): return float(np.mean([r[key] for r in rows]))
print('\nIngredient breakdown (per 2-day episode, averaged over the 20 test days):')
print(f'  {"ingredient":<28}{"baseline":>12}{"trained":>12}{"delta":>12}')
for key, label in [
    ('solar_used', 'Solar used (kWh)'),
    ('solar_curtailed', 'Solar wasted (kWh)'),
    ('shared', 'Shared (kWh)'),
    ('grid_import', 'Grid import (kWh)'),
    ('grid_cost', 'Grid cost ($)'),
    ('battery_throughput', 'Battery wear (kWh)'),
    ('unmet', 'Unmet demand (kWh)'),
]:
    b = avg_ingredient(baseline_ings, key); t = avg_ingredient(trained_ings, key)
    print(f'  {label:<28}{b:>12.2f}{t:>12.2f}{t-b:>+12.2f}')

plt.figure(figsize=(9, 4))
plt.plot(baseline_scores, label='Baseline rules')
plt.plot(trained_scores, label='Trained MARL')
plt.title('Evaluation over 20 held-out days')
plt.xlabel('Day'); plt.ylabel('Cluster reward')
plt.legend(); plt.grid(alpha=0.3)
plt.show()

# %% 7. Export to the app's JSON format
def export_policy(net):
    sd = {k: v.detach().cpu() for k, v in net.state_dict().items()}
    def m(x): return np.asarray(x, dtype=float).tolist()
    return {
        'w1': m(sd['body.0.weight']), 'b1': m(sd['body.0.bias']),
        'w2': m(sd['body.2.weight']), 'b2': m(sd['body.2.bias']),
        'w3': m(sd['mean.weight']),   'b3': m(sd['mean.bias']),
    }

model_file = {
    'format': 'marl-energy-v2',
    'createdAt': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
    'obsDim': OBS_DIM,
    'actDim': ACT_DIM,
    'policies': {t: export_policy(net) for t, net in nets.items()},
    'eval': {
        t: {
            'reward': float(np.mean(trained_scores)),
            'baselineReward': float(np.mean(baseline_scores)),
            'cost': 0.0, 'baselineCost': 0.0,
            'solarUtilization': 0.0, 'baselineSolarUtilization': 0.0,
            'energyShared': 0.0, 'renewableShare': 0.0,
        } for t in nets
    },
    'trainedSteps': PPO_EPISODES * 2 * 96,
}
with open('marl_model.json', 'w') as f:
    json.dump(model_file, f)
size_kb = len(json.dumps(model_file)) / 1024
print(f'Exported marl_model.json ({size_kb:.0f} KB) with {len(nets)} policies: {list(nets)}')
print("Download this file and upload it on the app's Training page.")
from google.colab import files
files.download('marl_model.json')
