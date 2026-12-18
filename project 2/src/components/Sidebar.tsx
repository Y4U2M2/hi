import {
  LayoutDashboard, Activity, Bot, Workflow, Brain, GitCompare, BarChart3,
  Settings, Sun, CloudRain, TrendingUp, Leaf, AlertTriangle,
  FlaskConical, Trophy, Zap, ArrowLeftRight,
} from 'lucide-react';
import type { PageId, PageGroup } from '@/types';

interface NavItem {
  id: PageId;
  label: string;
  icon: typeof LayoutDashboard;
  group: PageGroup;
}

interface NavGroup {
  id: PageGroup;
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'command',
    label: 'Command Center',
    items: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard, group: 'command' },
      { id: 'live', label: 'Live Simulation', icon: Activity, group: 'command' },
      { id: 'energyflow', label: 'Energy Flow', icon: Workflow, group: 'command' },
      { id: 'analytics', label: 'Analytics', icon: BarChart3, group: 'command' },
    ],
  },
  {
    id: 'intelligence',
    label: 'Intelligence',
    items: [
      { id: 'agents', label: 'AI Agents', icon: Bot, group: 'intelligence' },
      { id: 'training', label: 'MARL Training', icon: Brain, group: 'intelligence' },
      { id: 'leaderboard', label: 'Agent Leaderboard', icon: Trophy, group: 'intelligence' },
      { id: 'marketplace', label: 'Energy Marketplace', icon: ArrowLeftRight, group: 'intelligence' },
    ],
  },
  {
    id: 'optimization',
    label: 'Optimization',
    items: [
      { id: 'comparison', label: 'Baseline vs MARL', icon: GitCompare, group: 'optimization' },
      { id: 'carbon', label: 'Carbon Intelligence', icon: Leaf, group: 'optimization' },
    ],
  },
  {
    id: 'prediction',
    label: 'Prediction',
    items: [
      { id: 'forecasting', label: 'Forecasting', icon: TrendingUp, group: 'prediction' },
      { id: 'weather', label: 'Weather Impact', icon: CloudRain, group: 'prediction' },
      { id: 'anomaly', label: 'Anomaly Detection', icon: AlertTriangle, group: 'prediction' },
      { id: 'whatif', label: 'What-If Lab', icon: FlaskConical, group: 'prediction' },
    ],
  },
  {
    id: 'energy',
    label: 'System',
    items: [
      { id: 'settings', label: 'Settings', icon: Settings, group: 'energy' },
    ],
  },
];

export function Sidebar({
  currentPage,
  onNavigate,
}: {
  currentPage: PageId;
  onNavigate: (page: PageId) => void;
  collapsed?: boolean;
}) {
  return (
    <aside className="w-60 shrink-0 h-screen sticky top-0 border-r border-violet-400/15 bg-black/85 backdrop-blur-xl flex flex-col z-30 shadow-[12px_0_40px_rgba(139,92,246,0.06)]">
      {/* Logo */}
      <div className="h-16 shrink-0 flex items-center gap-3 px-4 border-b border-violet-400/15">
        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500/20 to-blue-500/10 flex items-center justify-center shrink-0 border border-violet-400/25 shadow-[0_0_16px_rgba(139,92,246,0.25)]">
          <Zap className="w-5 h-5 text-violet-300" />
        </div>
        <div className="overflow-hidden">
          <div className="text-xs font-semibold text-white/90 tracking-wide">ENERGYHIVE</div>
          <div className="text-[10px] text-violet-200/55 tracking-wider">AI ENERGY PLATFORM</div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 min-h-0 py-2 overflow-y-auto overscroll-contain scrollbar-thin">
        {NAV_GROUPS.map((group) => (
          <div key={group.id} className="mb-1">
            <div className="px-4 py-1.5 text-[10px] font-semibold text-violet-300/55 uppercase tracking-wider [@media(max-height:820px)]:py-1">
              {group.label}
            </div>
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = currentPage === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onNavigate(item.id)}
                  className={`w-full flex items-center gap-3 px-4 py-2 text-sm transition-all duration-200 group relative [@media(max-height:820px)]:py-1.5 ${
                    active
                      ? 'text-violet-100 bg-violet-500/[0.12]'
                      : 'text-white/55 hover:text-white/85 hover:bg-white/[0.04]'
                  }`}
                >
                  {active && (
                    <span className="absolute left-0 top-0 bottom-0 w-0.5 rounded-r-full bg-gradient-to-b from-violet-400 to-fuchsia-400" />
                  )}
                  <Icon
                    className={`w-[16px] h-[16px] shrink-0 transition-colors ${
                      active ? 'text-violet-300' : 'text-white/40 group-hover:text-white/70'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="shrink-0 p-4 border-t border-white/[0.08]">
        <div className="text-[10px] text-white/30 leading-relaxed">
          SDG 7 Research Prototype
          <br />
          Simulation / Research Demo
        </div>
      </div>
    </aside>
  );
}
