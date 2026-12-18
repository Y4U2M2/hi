import { useState } from 'react';
import { Sidebar } from '@/components/Sidebar';
import { TopBar } from '@/components/TopBar';
import { ToastContainer, showToast } from '@/components/Toast';
import { LandingPage } from '@/pages/LandingPage';
import { OverviewDashboard } from '@/pages/OverviewDashboard';
import { LiveSimulation } from '@/pages/LiveSimulation';
import { BuildingAgents } from '@/pages/BuildingAgents';
import { EnergyFlowPage } from '@/pages/EnergyFlowPage';
import { MARLTraining as MPCOptimizer } from '@/pages/MARLTraining';import { BaselineVsMARL } from '@/pages/BaselineVsMARL';
import { Analytics } from '@/pages/Analytics';
import { SettingsPanel } from '@/pages/SettingsPanel';
import { Forecasting } from '@/pages/Forecasting';
import { WhatIfLab } from '@/pages/WhatIfLab';
import { CarbonIntelligence } from '@/pages/CarbonIntelligence';
import { AnomalyDetection } from '@/pages/AnomalyDetection';
import { AgentLeaderboard } from '@/pages/AgentLeaderboard';
import { WeatherImpact } from '@/pages/WeatherImpact';
import { EnergyMarketplace } from '@/pages/EnergyMarketplace';
import { useSimulation } from '@/hooks/useSimulation';
import type { PageId } from '@/types';
import { Play, CheckCircle } from 'lucide-react';

function App() {
  const [showLanding, setShowLanding] = useState(true);
  const [currentPage, setCurrentPage] = useState<PageId>('overview');
  const sim = useSimulation();

  if (showLanding) {
    return (
      <>
        <LandingPage
          onLaunch={() => {
            setShowLanding(false);
            sim.start();
          }}
          onConfig={() => {
            setShowLanding(false);
            setCurrentPage('settings');
          }}
        />
        <ToastContainer />
      </>
    );
  }

  const pageTitle: Record<PageId, string> = {
    overview: 'Overview Dashboard',
    live: 'Live Energy Simulation',
    agents: 'AI Agents',
    energyflow: 'Energy Flow Map',
    training: 'MPC Optimizer',
    comparison: 'Baseline vs MARL',
    analytics: 'Analytics',
    forecasting: 'Energy Forecasting',
    weather: 'Weather Impact',
    carbon: 'Carbon Intelligence',
    anomaly: 'Anomaly Detection',
    whatif: 'What-If Scenario Lab',
    marketplace: 'Energy Marketplace',
    leaderboard: 'Agent Leaderboard',
    settings: 'Settings',
  };

  return (
    <div className="relative flex min-h-screen overflow-x-clip bg-black text-white/90">
      {/* Ambient background glow echoing the landing page */}
      <div className="pointer-events-none fixed inset-0 z-0" aria-hidden="true">
        <div className="absolute -top-1/4 left-1/4 h-[700px] w-[700px] rounded-full bg-violet-600/[0.12] blur-[140px]" />
        <div className="absolute top-1/3 -right-1/4 h-[600px] w-[600px] rounded-full bg-blue-600/[0.09] blur-[140px]" />
        <div className="absolute bottom-0 left-1/3 h-[500px] w-[500px] rounded-full bg-fuchsia-500/[0.08] blur-[120px]" />
      </div>
      <Sidebar
        currentPage={currentPage}
        onNavigate={setCurrentPage}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          simTime={sim.simTime}
          dayCount={sim.dayCount}
          isRunning={sim.isRunning}
          speed={sim.speed}
          mode={sim.mode}
          mpcReady={sim.mpcReady}
          onStart={sim.start}
          onPause={sim.pause}
          onReset={sim.reset}
          onSpeedChange={sim.setSpeed}
          onModeChange={sim.setMode}
          isDemoRunning={sim.isDemoRunning}
        />

        <main className="relative z-10 flex-1 p-6 overflow-x-hidden">
          {/* Page header */}
          <div className="mb-6">
            <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.24em] text-violet-200/70">
              <span className="h-1.5 w-1.5 rounded-full bg-violet-400 shadow-[0_0_10px_rgba(167,139,250,0.9)]" />
              EnergyHive research studio
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-white">{pageTitle[currentPage]}</h1>
            <div className="mt-3 h-px bg-gradient-to-r from-violet-400/60 via-fuchsia-400/25 to-transparent" />
          </div>

          {/* Demo mode banner */}
          {sim.demoComplete && (
            <div className="glass-card p-4 mb-6 bg-violet-500/5 border-violet-500/20 flex items-center gap-3 animate-fade-in">
              <CheckCircle className="w-5 h-5 text-violet-300 shrink-0" />
              <div className="flex-1">
                <span className="text-sm font-medium text-violet-200">24-HOUR SIMULATION COMPLETE</span>
                <span className="text-sm text-white/50 ml-2">
                  — Check the Comparison page for results, or explore Analytics for detailed charts.
                </span>
              </div>
              <button
                onClick={() => setCurrentPage('comparison')}
                className="text-sm text-violet-200 hover:text-violet-100 transition-colors"
              >
                View Results →
              </button>
            </div>
          )}

          {/* Demo button */}
          {currentPage === 'overview' && !sim.isRunning && !sim.isDemoRunning && (
            <div className="mb-6">
              <button
                onClick={() => {
                  sim.runDemo();
                  showToast('Running 24-hour demonstration...', 'info');
                }}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500/15 to-violet-500/15 border border-amber-400/25 text-amber-200 text-sm font-medium hover:from-amber-500/25 hover:to-violet-500/25 transition-all"
              >
                <Play className="w-4 h-4" />
                Run 24-Hour Demonstration
              </button>
            </div>
          )}

          {/* Page content */}
          {currentPage === 'overview' && (
            <OverviewDashboard currentStep={sim.currentStep} history={sim.engine.history} />
          )}
          {currentPage === 'live' && (
            <LiveSimulation currentStep={sim.currentStep} history={sim.engine.history} mpcPlan={sim.engine.mpcPlan} mode={sim.mode} marlModel={sim.marlModel} />
          )}
          {currentPage === 'agents' && (
            <BuildingAgents currentStep={sim.currentStep} history={sim.engine.history} />
          )}
          {currentPage === 'energyflow' && (
            <EnergyFlowPage currentStep={sim.currentStep} history={sim.engine.history} mpcPlan={sim.engine.mpcPlan} mode={sim.mode} marlModel={sim.marlModel} />
          )}
          {currentPage === 'training' && (
            <MPCOptimizer
              engine={sim.engine}
              marlModel={sim.marlModel}
              modelVersions={sim.modelVersions}
              uploadMarlModel={sim.uploadMarlModel}
              activateMarlModel={sim.activateMarlModel}
            />
          )}
          {currentPage === 'comparison' && (
            <BaselineVsMARL engine={sim.engine} />
          )}
          {currentPage === 'analytics' && (
            <Analytics engine={sim.engine} />
          )}
          {currentPage === 'forecasting' && (
            <Forecasting engine={sim.engine} />
          )}
          {currentPage === 'whatif' && (
            <WhatIfLab engine={sim.engine} />
          )}
          {currentPage === 'carbon' && (
            <CarbonIntelligence engine={sim.engine} />
          )}
          {currentPage === 'anomaly' && (
            <AnomalyDetection engine={sim.engine} currentStep={sim.currentStep} />
          )}
          {currentPage === 'leaderboard' && (
            <AgentLeaderboard engine={sim.engine} />
          )}
          {currentPage === 'marketplace' && (
            <EnergyMarketplace engine={sim.engine} currentStep={sim.currentStep} />
          )}
          {currentPage === 'weather' && (
            <WeatherImpact
              engine={sim.engine}
              weather={sim.weather}
              weatherIsReal={sim.weatherIsReal}
              weatherLocationName={sim.weatherLocation.name}
              realWeather={sim.realWeather}
              cloudOverride={sim.cloudOverride}
              onCloudOverrideChange={sim.setCloudOverride}
            />
          )}
          {currentPage === 'settings' && (
            <SettingsPanel
              engine={sim.engine}
              config={sim.config}
              onUpdateConfig={sim.updateConfig}
              savedRuns={sim.savedRuns}
              onRefreshSavedRuns={sim.refreshSavedRuns}
              onLoadRunConfig={sim.updateConfig}
              weatherLocation={sim.weatherLocation}
              onWeatherLocationChange={sim.setWeatherLocation}
              weatherIsReal={sim.weatherIsReal}
            />
          )}
        </main>
      </div>

      <ToastContainer />
    </div>
  );
}

export default App;
