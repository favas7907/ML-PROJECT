import React, { useState } from 'react';
import {
  Cpu,
  ShieldCheck,
  Trash2,
  RefreshCw,
  LogOut,
  User as UserIcon,
  Save,
  CheckCircle2,
  Sliders,
} from 'lucide-react';
import type { DetectorModelStatus } from '../types/forensics';
import {
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  DetectorStatusIndicator,
} from '../components/ui/DesignSystem';

interface SettingsPageProps {
  modelStatus: DetectorModelStatus | null;
  historyCount: number;
  currentUser?: {
    uid: string;
    email: string | null;
    displayName: string | null;
  } | null;
  onRefreshStatus: () => void;
  onRequestClearHistory: () => void;
  onUpdateDisplayName?: (nextDisplayName: string) => Promise<void>;
  onSignOut?: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  modelStatus,
  historyCount,
  currentUser,
  onRefreshStatus,
  onRequestClearHistory,
  onUpdateDisplayName,
  onSignOut,
}) => {
  const [nameInput, setNameInput] = useState(
    currentUser?.displayName || ''
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateDisplayName) return;
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setProfileError('Display name cannot be empty.');
      return;
    }
    if (trimmed.length > 120) {
      setProfileError('Display name must be 120 characters or fewer.');
      return;
    }
    setProfileError(null);
    setProfileSaved(false);
    setSavingProfile(true);
    try {
      await onUpdateDisplayName(trimmed);
      setProfileSaved(true);
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'Unable to update display name.'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="space-y-6" data-testid="settings-page">
      <PageHeader
        category="Workspace Preferences & Privacy"
        title="Settings"
        description="Manage your researcher profile, inspect active voice authenticity detector parameters, and control your private analysis history."
        actions={
          <SecondaryButton
            size="sm"
            onClick={onRefreshStatus}
            icon={<RefreshCw className="w-3.5 h-3.5 text-[#60A5FA]" />}
          >
            Refresh Detector Status
          </SecondaryButton>
        }
      />

      {/* Section 1: Researcher Account Profile */}
      {currentUser && (
        <section
          className="bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 sm:p-6 space-y-5"
          data-testid="settings-account-section"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#1D2A3C] pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-[9px] bg-[#152236] border border-[#26354A] flex items-center justify-center text-[#60A5FA] shrink-0">
                <UserIcon className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-[#F1F5F9]">
                  Account Profile
                </h2>
                <p className="text-xs text-[#A3B2C7] mt-0.5">
                  Personalize your analyst display name and manage your active session.
                </p>
              </div>
            </div>

            {onSignOut && (
              <SecondaryButton
                size="sm"
                tone="danger"
                onClick={onSignOut}
                data-testid="settings-sign-out-btn"
                icon={<LogOut className="w-3.5 h-3.5" />}
              >
                Sign Out
              </SecondaryButton>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <dl className="lg:col-span-6 space-y-2.5 text-xs">
              <div className="flex justify-between gap-4 py-2 border-b border-[#1D2A3C]">
                <dt className="text-[#A3B2C7]">Email Address</dt>
                <dd
                  className="font-mono text-[#F1F5F9] text-right truncate"
                  data-testid="settings-user-email"
                >
                  {currentUser.email || 'Not set'}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2 border-b border-[#1D2A3C]">
                <dt className="text-[#A3B2C7]">Display Name</dt>
                <dd className="text-[#F1F5F9] font-medium text-right truncate">
                  {currentUser.displayName || 'Authenticated Researcher'}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2 border-b border-[#1D2A3C]">
                <dt className="text-[#A3B2C7]">Stored Verification Records</dt>
                <dd className="font-mono text-[#60A5FA] text-right">
                  {historyCount} record(s)
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2">
                <dt className="text-[#A3B2C7]">Session Status</dt>
                <dd className="text-[#34D399] font-medium text-right">
                  Active Authenticated Session
                </dd>
              </div>
            </dl>

            <form
              onSubmit={handleSaveProfile}
              className="lg:col-span-6 bg-[#0D1727] border border-[#26354A] rounded-[12px] p-4 space-y-3"
            >
              <div>
                <label
                  htmlFor="settings-display-name"
                  className="block text-xs font-medium text-[#F1F5F9] mb-1.5"
                >
                  Update Researcher Display Name
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    id="settings-display-name"
                    type="text"
                    value={nameInput}
                    onChange={(e) => {
                      setNameInput(e.target.value);
                      setProfileSaved(false);
                    }}
                    placeholder="Enter display name"
                    data-testid="settings-display-name-input"
                    className="flex-1 px-3 py-2 rounded-[9px] bg-[#111B2B] border border-[#26354A] text-xs text-[#F1F5F9] placeholder-[#718198] focus:outline-none focus:border-[#60A5FA]"
                  />
                  <PrimaryButton
                    type="submit"
                    size="sm"
                    loading={savingProfile}
                    data-testid="settings-save-profile-btn"
                    icon={<Save className="w-3.5 h-3.5" />}
                  >
                    Save Profile
                  </PrimaryButton>
                </div>
              </div>

              {profileError && (
                <p className="text-xs text-[#FB7185]">{profileError}</p>
              )}
              {profileSaved && (
                <p className="text-xs text-[#34D399] inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Display name updated.</span>
                </p>
              )}
            </form>
          </div>
        </section>
      )}

      {/* Section 2: Detector Readiness & Audio Verification Parameters */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-[#1D2A3C] pb-3.5">
            <Cpu className="w-4 h-4 text-[#60A5FA]" />
            <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-[#F1F5F9]">
              Active Detection Model
            </h2>
          </div>

          <DetectorStatusIndicator modelStatus={modelStatus} />

          <dl className="space-y-2.5 text-xs pt-2">
            <div className="flex justify-between gap-4 py-1.5 border-b border-[#1D2A3C]">
              <dt className="text-[#A3B2C7]">Detector State</dt>
              <dd
                className={`font-mono ${
                  modelStatus?.ready ? 'text-[#34D399]' : 'text-[#FBBF24]'
                }`}
              >
                {modelStatus?.ready ? 'Ready for Inference' : 'Initializing / Offline'}
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-1.5 border-b border-[#1D2A3C]">
              <dt className="text-[#A3B2C7]">Active Checkpoint</dt>
              <dd className="font-mono text-[#F1F5F9] text-right truncate">
                {modelStatus?.model_name || 'Vansh180/deepfake-audio-wav2vec2'}
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-1.5 border-b border-[#1D2A3C]">
              <dt className="text-[#A3B2C7]">Model Revision &amp; License</dt>
              <dd className="font-mono text-[#F1F5F9] text-right">
                {modelStatus?.model_version || 'e1197e2063de'} ·{' '}
                {modelStatus?.license || 'MIT'}
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-1.5">
              <dt className="text-[#A3B2C7]">Execution Device</dt>
              <dd className="font-mono text-[#A3B2C7] text-right uppercase">
                {modelStatus?.device || 'CPU'}
              </dd>
            </div>
          </dl>
        </section>

        <section className="lg:col-span-6 bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-[#1D2A3C] pb-3.5">
            <Sliders className="w-4 h-4 text-[#38BDF8]" />
            <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-[#F1F5F9]">
              Audio Preprocessing &amp; Thresholds
            </h2>
          </div>

          <dl className="space-y-2.5 text-xs">
            <div className="flex justify-between gap-4 py-1.5 border-b border-[#1D2A3C]">
              <dt className="text-[#A3B2C7]">Target Sample Rate</dt>
              <dd className="font-mono text-[#F1F5F9] text-right">
                {modelStatus?.target_sample_rate_hz || 16000} Hz · Mono PCM
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-1.5 border-b border-[#1D2A3C]">
              <dt className="text-[#A3B2C7]">Analysis Segment Window</dt>
              <dd className="font-mono text-[#F1F5F9] text-right">
                {modelStatus?.window_seconds.toFixed(1) ?? '4.0'} seconds
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-1.5 border-b border-[#1D2A3C]">
              <dt className="text-[#A3B2C7]">Classification Thresholds</dt>
              <dd className="font-mono text-[#F1F5F9] text-right">
                &le; {modelStatus?.threshold_genuine.toFixed(2) ?? '0.40'} Genuine · &ge;{' '}
                {modelStatus?.threshold_synthetic.toFixed(2) ?? '0.60'} Synthetic
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-1.5 border-b border-[#1D2A3C]">
              <dt className="text-[#A3B2C7]">Uncertainty Interval</dt>
              <dd className="font-mono text-[#FBBF24] text-right">
                0.40 – 0.60 (Inconclusive)
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-1.5 border-b border-[#1D2A3C]">
              <dt className="text-[#A3B2C7]">Supported Audio Formats</dt>
              <dd className="font-mono text-[#F1F5F9] text-right">
                {(
                  modelStatus?.supported_formats || [
                    'WAV',
                    'MP3',
                    'FLAC',
                    'OGG',
                    'M4A',
                    'WEBM',
                  ]
                ).join(', ')}
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-1.5">
              <dt className="text-[#A3B2C7]">Upload Limits</dt>
              <dd className="font-mono text-[#F1F5F9] text-right">
                Max {modelStatus?.max_file_size_mb ?? 25} MB · Max{' '}
                {modelStatus?.max_duration_seconds ?? 300}s
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {/* Section 3: Data Retention & Privacy Controls */}
      <section className="bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex items-center gap-2 text-[18px] font-semibold tracking-[-0.015em] text-[#F1F5F9]">
            <ShieldCheck className="w-4 h-4 text-[#34D399]" />
            <h2>Data Retention &amp; Privacy Controls</h2>
          </div>
          <p className="text-xs sm:text-sm text-[#A3B2C7] leading-relaxed">
            Uploaded audio recordings and live microphone clips are decoded in
            ephemeral memory and deleted immediately after analysis. Only
            structured verification metadata (scores, segment timestamps, and
            acoustic descriptors) is saved to your private account history (
            <strong className="font-mono text-[#F1F5F9]">
              {historyCount}
            </strong>{' '}
            record(s)).
          </p>
        </div>

        <div className="shrink-0">
          <SecondaryButton
            size="md"
            tone="danger"
            disabled={historyCount === 0}
            onClick={onRequestClearHistory}
            data-testid="settings-clear-history-btn"
            icon={<Trash2 className="w-4 h-4" />}
          >
            Purge Account History ({historyCount})
          </SecondaryButton>
        </div>
      </section>
    </div>
  );
};
