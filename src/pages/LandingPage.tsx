import {
  Activity,
  ArrowRight,
  Brain,
  Check,
  FlaskConical,
  Leaf,
  Play,
  Settings,
  Sparkles,
  Sun,
  TrendingUp,
} from 'lucide-react';
import { GrainGradient } from '@paper-design/shaders-react';

const capabilities = [
  { icon: Brain, label: 'MPC Optimization', tone: 'text-violet-100' },
  { icon: TrendingUp, label: 'Energy Forecasting', tone: 'text-pink-100' },
  { icon: FlaskConical, label: 'What-If Scenarios', tone: 'text-blue-100' },
  { icon: Leaf, label: 'Carbon Intelligence', tone: 'text-fuchsia-100' },
  { icon: Activity, label: 'Live Simulation', tone: 'text-pink-100' },
];

export function LandingPage({
  onLaunch,
  onConfig,
}: {
  onLaunch: () => void;
  onConfig: () => void;
}) {
  return (
    <main className="relative min-h-screen overflow-hidden bg-black text-white">
      <div className="fixed inset-0 h-screen w-screen overflow-hidden">
        <GrainGradient
          width={1280}
          height={720}
          colors={['#7300ff', '#eba8ff', '#00bfff', '#2b00ff']}
          colorBack="#000000"
          softness={0.5}
          intensity={0.5}
          noise={0.25}
          shape="corners"
          speed={1}
          className="!block !h-full !w-full"
          style={{ width: '100%', height: '100%' }}
        />
      </div>

      <section className="relative z-10 flex min-h-screen items-center justify-center px-4 py-6 sm:px-8">
        <div className="relative w-full max-w-[430px] overflow-hidden rounded-[32px] bg-transparent shadow-2xl shadow-black/40 backdrop-blur-[24px]">
          <div className="relative overflow-hidden rounded-[32px] bg-transparent">
            <div
              className="pointer-events-none absolute inset-0 bg-gradient-to-br from-violet-500/10 via-blue-500/[0.08] to-pink-500/10"
              style={{ animation: 'pulse 6s ease-in-out infinite' }}
            />
            <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden="true">
              <span className="energy-particle" />
              <span className="energy-particle" />
              <span className="energy-particle" />
              <span className="energy-particle" />
              <span className="energy-particle" />
              <span className="energy-particle" />
              <span className="energy-particle" />
              <span className="energy-particle" />
              <span className="energy-particle" />
              <span className="energy-particle" />
            </div>
            <div className="relative z-10 px-5 py-6 sm:px-7 sm:py-7">
            <div className="mb-6 flex justify-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/20 bg-white/[0.08] shadow-[0_0_24px_rgba(139,92,246,0.25)]">
                <Sun className="h-5 w-5 text-white" strokeWidth={1.8} />
              </div>
            </div>

            <div className="mb-6 text-center">
              <p className="mb-2 text-[9px] font-semibold uppercase tracking-[0.34em] text-violet-200/75">
                ENERGYHIVE / RESEARCH STUDIO
              </p>
              <h1 className="text-[1.8rem] font-semibold leading-[1.08] tracking-[-0.045em] text-white sm:text-[2rem]">
                Intelligent energy,
                <br />
                coordinated together.
              </h1>
              <p className="mx-auto mt-3 max-w-[330px] text-[13px] leading-5 text-white/65">
                Explore a research-grade simulation for solar-powered building clusters and multi-agent energy coordination.
              </p>
            </div>

            <div className="mb-5 flex items-center gap-2.5 text-[10px] font-medium text-white/45">
              <span className="h-px flex-1 bg-white/20" />
              <span className="flex items-center gap-1.5 uppercase tracking-[0.16em]">
                <Sparkles className="h-3 w-3 text-pink-100" />
                Research prototype
              </span>
              <span className="h-px flex-1 bg-white/20" />
            </div>

            <div className="mb-5 space-y-2">
              {capabilities.map(({ icon: Icon, label, tone }) => (
                <div
                  key={label}
                  className="group flex items-center gap-3 rounded-xl border border-white/[0.18] bg-black/[0.24] px-3.5 py-2.5 transition-all duration-300 hover:border-white/35 hover:bg-white/[0.08]"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.14] bg-black/20">
                    <Icon className={`h-3.5 w-3.5 ${tone}`} strokeWidth={1.8} />
                  </span>
                  <span className="text-[13px] text-white/90">{label}</span>
                  <Check className="ml-auto h-3 w-3 text-white/55 transition-colors group-hover:text-violet-200" />
                </div>
              ))}
            </div>

            <div className="grid gap-2.5">
              <button
                onClick={onLaunch}
                className="group flex items-center justify-center gap-2 rounded-xl border border-violet-200/40 bg-white/[0.11] px-4 py-3 text-[13px] font-semibold text-white transition-all duration-300 hover:border-violet-200/70 hover:bg-white/[0.18] hover:shadow-[0_0_24px_rgba(139,92,246,0.22)]"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Launch simulation
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </button>
              <button
                onClick={onConfig}
                className="flex items-center justify-center gap-2 rounded-xl border border-white/35 bg-white/[0.035] px-4 py-3 text-[13px] font-medium text-white/75 transition-all duration-300 hover:border-white/60 hover:bg-white/[0.1] hover:text-white"
              >
                <Settings className="h-3.5 w-3.5 text-violet-200" />
                Config
              </button>
            </div>

            <p className="mt-5 text-center text-[10px] leading-4 text-white/55">
              Built for SDG 7 research, experimentation, and transparent decision-making.
            </p>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
