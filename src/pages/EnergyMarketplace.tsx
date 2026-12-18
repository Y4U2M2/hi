import { useMemo } from 'react';
import { ArrowLeftRight, DollarSign, Zap, Users, Store, ArrowDownToLine, ArrowUpFromLine } from 'lucide-react';
import type { SimulationEngine } from '@/simulation/engine';
import type { SimulationStep } from '@/types';
import { buildMarketState } from '@/simulation/marketplace';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
} from 'recharts';
import { BarChartDefs, BarChartGrid, BarChartLegend, BarChartTooltip, barActiveProps, barAxisTick, barFill } from '@/components/BarChartKit';

export function EnergyMarketplace({ engine, currentStep }: { engine: SimulationEngine; currentStep: SimulationStep | null }) {
  const history = engine.history;

  const market = useMemo(() => {
    if (!currentStep) return null;
    return buildMarketState(currentStep.buildings, engine.config, currentStep.gridPrice);
  }, [currentStep, engine]);

  // Cumulative peer-to-peer trading across the run
  const cumulative = useMemo(() => {
    let totalTraded = 0;
    let totalValue = 0;
    let trades = 0;
    const byBuilding = new Map<string, { name: string; sold: number; bought: number; revenue: number; spend: number }>();
    for (const step of history) {
      const m = buildMarketState(step.buildings, engine.config, step.gridPrice);
      totalTraded += m.totalTraded;
      totalValue += m.totalValue;
      trades += m.trades.length;
      for (const t of m.trades) {
        const seller = byBuilding.get(t.sellerId) || { name: t.sellerName, sold: 0, bought: 0, revenue: 0, spend: 0 };
        seller.sold += t.amount * 0.25;
        seller.revenue += t.totalValue;
        byBuilding.set(t.sellerId, seller);
        const buyer = byBuilding.get(t.buyerId) || { name: t.buyerName, sold: 0, bought: 0, revenue: 0, spend: 0 };
        buyer.bought += t.amount * 0.25;
        buyer.spend += t.totalValue;
        byBuilding.set(t.buyerId, buyer);
      }
    }
    return { totalTraded, totalValue, trades, byBuilding: Array.from(byBuilding.entries()) };
  }, [history, engine]);

  const chartData = useMemo(() => {
    return history.slice(-96).map((s) => {
      const m = buildMarketState(s.buildings, engine.config, s.gridPrice);
      return {
        time: s.timestamp,
        traded: parseFloat(m.totalTraded.toFixed(2)),
        value: parseFloat(m.totalValue.toFixed(3)),
        price: parseFloat((m.internalPrice * 100).toFixed(1)),
      };
    });
  }, [history, engine]);

  if (!currentStep) {
    return (
      <div className="flex flex-col items-center justify-center h-[50vh] text-center">
        <Store className="w-12 h-12 text-white/30 mb-4" />
        <h2 className="text-xl text-white/80 mb-2">Peer-to-Peer Energy Marketplace</h2>
        <p className="text-sm text-white/45 max-w-md">
          Run the simulation to see buildings trade surplus solar energy directly
          with each other at an internal price between grid buy and sell rates.
        </p>
      </div>
    );
  }

  const savingsVsGrid = cumulative.totalValue * (currentStep ? 0.25 : 0); // buyers pay 75% of grid rate

  return (
    <div className="space-y-6 animate-fade-in">
      {/* How it works */}
      <div className="glass-card p-4 bg-violet-500/5 border-violet-500/20 flex items-start gap-3">
        <ArrowLeftRight className="w-5 h-5 text-violet-300 mt-0.5 shrink-0" />
        <div>
          <h3 className="text-sm font-medium text-violet-200 mb-1">Peer-to-Peer Energy Trading</h3>
          <p className="text-xs text-white/55">
            Buildings with surplus solar offer energy; buildings with deficit bid for it.
            Trades settle at 75% of the current grid price — sellers earn more than a feed-in
            tariff would pay, buyers pay less than the grid rate. Everybody wins.
          </p>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="glass-card p-4">
          <div className="flex items-center gap-2 mb-2">
            <ArrowLeftRight className="w-4 h-4 text-violet-300" />
            <span className="text-xs text-white/45">Internal Price</span>
          </div>
          <div className="text-2xl font-bold text-violet-200">
            ${(market?.internalPrice || 0).toFixed(3)}
            <span className="text-sm text-white/45 font-normal">/kWh</span>
          </div>
          <div className="text-[10px] text-white/30 mt-1">
            Grid: ${currentStep.gridPrice.toFixed(3)}/kWh
          </div>
        </div>
        <div className="glass-card p-4">
          <div className="flex items-center gap-2 mb-2">
            <Zap className="w-4 h-4 text-amber-400" />
            <span className="text-xs text-white/45">Trading Now</span>
          </div>
          <div className="text-2xl font-bold text-amber-300">
            {(market?.totalTraded || 0).toFixed(1)} <span className="text-sm font-normal text-white/45">kW</span>
          </div>
        </div>
        <div className="glass-card p-4">
          <div className="flex items-center gap-2 mb-2">
            <DollarSign className="w-4 h-4 text-violet-300" />
            <span className="text-xs text-white/45">Total Traded Value</span>
          </div>
          <div className="text-2xl font-bold text-violet-200">
            ${cumulative.totalValue.toFixed(2)}
          </div>
          <div className="text-[10px] text-white/30 mt-1">{cumulative.trades} trades this run</div>
        </div>
        <div className="glass-card p-4">
          <div className="flex items-center gap-2 mb-2">
            <Users className="w-4 h-4 text-violet-300" />
            <span className="text-xs text-white/45">Buyer Savings vs Grid</span>
          </div>
          <div className="text-2xl font-bold text-violet-300">
            ${(cumulative.totalValue * 0.25).toFixed(2)}
          </div>
          <div className="text-[10px] text-white/30 mt-1">25% below grid price</div>
        </div>
      </div>

      {/* Live order book */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card p-5">
          <h3 className="text-sm font-medium text-white/80 mb-1 flex items-center gap-2">
            <ArrowUpFromLine className="w-4 h-4 text-violet-300" /> Sell Offers
          </h3>
          <p className="text-xs text-white/45 mb-3">Surplus energy available right now</p>
          {market && market.offers.length > 0 ? (
            <div className="space-y-2">
              {market.offers.map((o) => (
                <div key={o.buildingId} className="flex items-center justify-between bg-violet-500/5 border border-violet-500/20 rounded-lg px-3 py-2">
                  <div>
                    <div className="text-sm text-white/90">{o.buildingName}</div>
                    <div className="text-[10px] text-white/45">{o.buildingId}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-mono text-violet-200">{o.amount.toFixed(2)} kW</div>
                    <div className="text-[10px] text-white/45">${o.price.toFixed(3)}/kWh</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-xs text-white/45 py-4 text-center">No surplus offers at this timestep</div>
          )}
        </div>

        <div className="glass-card p-5">
          <h3 className="text-sm font-medium text-white/80 mb-1 flex items-center gap-2">
            <ArrowDownToLine className="w-4 h-4 text-amber-400" /> Buy Bids
          </h3>
          <p className="text-xs text-white/45 mb-3">Demand looking for local energy right now</p>
          {market && market.bids.length > 0 ? (
            <div className="space-y-2">
              {market.bids.map((b) => (
                <div key={b.buildingId} className="flex items-center justify-between bg-amber-500/5 border border-amber-500/20 rounded-lg px-3 py-2">
                  <div>
                    <div className="text-sm text-white/90">{b.buildingName}</div>
                    <div className="text-[10px] text-white/45">{b.buildingId}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-mono text-amber-300">{b.amount.toFixed(2)} kW</div>
                    <div className="text-[10px] text-white/45">up to ${b.maxPrice.toFixed(3)}/kWh</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-xs text-white/45 py-4 text-center">No active bids at this timestep</div>
          )}
        </div>
      </div>

      {/* Trades this step */}
      {market && market.trades.length > 0 && (
        <div className="glass-card p-5">
          <h3 className="text-sm font-medium text-white/80 mb-3">Trades Settled This Step</h3>
          <div className="space-y-1.5">
            {market.trades.map((t, i) => (
              <div key={i} className="flex items-center gap-3 text-xs bg-white/[0.03] rounded-lg px-3 py-2">
                <ArrowLeftRight className="w-3.5 h-3.5 text-violet-300 shrink-0" />
                <span className="text-violet-200">{t.sellerName}</span>
                <span className="text-white/30">→</span>
                <span className="text-amber-300">{t.buyerName}</span>
                <span className="flex-1" />
                <span className="font-mono text-white/80">{t.amount.toFixed(2)} kW</span>
                <span className="font-mono text-violet-200">@ ${t.price.toFixed(3)}</span>
                <span className="font-mono text-violet-300">${t.totalValue.toFixed(3)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Trading over time */}
      <div className="glass-card p-5">
        <h3 className="text-sm font-medium text-white/80 mb-4">Market Activity — Last 24 Hours</h3>
        <BarChartDefs prefix="market" series={[{ key: 'traded', color: '#c4b5fd' }]} />
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={chartData}>
            <BarChartGrid />
            <XAxis dataKey="time" axisLine={false} tickLine={false} tick={{ ...barAxisTick, fontSize: 9 }} interval="preserveStartEnd" />
            <YAxis axisLine={false} tickLine={false} tick={barAxisTick} />
            <Tooltip cursor={false} content={BarChartTooltip} />
            <Legend content={<BarChartLegend />} />
            <Bar dataKey="traded" fill={barFill('market', 'traded')} name="Energy Traded (kW)" radius={[6, 6, 0, 0]} activeBar={barActiveProps('market')} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Per-building ledger */}
      {cumulative.byBuilding.length > 0 && (
        <div className="glass-card p-5">
          <h3 className="text-sm font-medium text-white/80 mb-4">Building Trading Ledger (cumulative)</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/[0.1]">
                  <th className="text-left py-2 px-3 text-xs text-white/45 font-medium">Building</th>
                  <th className="text-right py-2 px-3 text-xs text-violet-300 font-medium">Sold (kWh)</th>
                  <th className="text-right py-2 px-3 text-xs text-amber-400 font-medium">Bought (kWh)</th>
                  <th className="text-right py-2 px-3 text-xs text-violet-300 font-medium">Revenue ($)</th>
                  <th className="text-right py-2 px-3 text-xs text-amber-400 font-medium">Spend ($)</th>
                  <th className="text-right py-2 px-3 text-xs text-white/45 font-medium">Net ($)</th>
                </tr>
              </thead>
              <tbody>
                {cumulative.byBuilding.map(([id, v]) => {
                  const net = v.revenue - v.spend;
                  return (
                    <tr key={id} className="border-b border-white/[0.04] hover:bg-white/[0.03]">
                      <td className="py-2 px-3">
                        <span className="text-white/80">{v.name}</span>
                        <span className="text-white/30 text-xs ml-2">{id}</span>
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-violet-200">{v.sold.toFixed(2)}</td>
                      <td className="py-2 px-3 text-right font-mono text-amber-300">{v.bought.toFixed(2)}</td>
                      <td className="py-2 px-3 text-right font-mono text-violet-200">${v.revenue.toFixed(3)}</td>
                      <td className="py-2 px-3 text-right font-mono text-amber-300">${v.spend.toFixed(3)}</td>
                      <td className={`py-2 px-3 text-right font-mono ${net >= 0 ? 'text-violet-400' : 'text-red-400'}`}>
                        {net >= 0 ? '+' : ''}${net.toFixed(3)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
