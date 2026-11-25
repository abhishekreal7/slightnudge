export function draftStatusLabel(state: {
  count: number;
  files: number;
  stored: boolean;
  saving?: boolean;
  uncertain?: boolean;
  feedback?: 'saved' | 'error' | null;
}) {
  if (state.uncertain) return state.saving ? 'Checking save status…' : 'Save outcome uncertain';
  if (state.saving) return 'Saving…';
  const pending = state.count ? `${state.count} change${state.count === 1 ? '' : 's'} pending` : '';
  const parts = [
    state.feedback === 'error' ? 'Save error' : '',
    pending,
    pending && state.files > 1 ? `${state.files} files` : '',
    pending && !state.stored ? 'in memory only' : '',
  ].filter(Boolean);
  return parts.join(' · ') || (state.feedback === 'saved' ? 'Saved' : 'No pending changes');
}
