import { LoadingOutlined } from '@ant-design/icons';
import { Alert, Button } from 'antd';
import { useEffect, useState } from 'react';
import { ExternalLinkIcon, RefreshIcon } from 'assets/icons';

/** Files that users can add to the scenario instead of running the script. */
const ProvideFiles = ({ paths }) => {
  if (!paths?.length) return null;

  return (
    <div style={{ overflowWrap: 'anywhere' }}>
      or add{' '}
      {paths.length === 1 ? paths[0] : `the ${paths.length} missing files`}
    </div>
  );
};

export const ScriptSuggestions = ({
  onToolSelected,
  loading,
  scriptSuggestions,
  onRecheck,
}) => {
  const [showLoading, setShowLoading] = useState(false);

  useEffect(() => {
    // Only show loading indicator if loading takes more than 200ms to avoid flicker
    const delay = loading ? 200 : 0;
    const timer = setTimeout(() => setShowLoading(loading), delay);
    return () => clearTimeout(timer);
  }, [loading]);

  if (showLoading)
    return (
      <div
        className="cea-script-suggestions"
        style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}
      >
        <LoadingOutlined spin />
        <div style={{ fontFamily: 'monospace' }}>
          Checking for required inputs...
        </div>
      </div>
    );

  if (!scriptSuggestions?.length) return null;

  return (
    <div className="cea-script-suggestions animate-fade-in">
      <Alert
        description={
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <b>Missing required inputs detected.</b>
            <div>Run the following scripts in order:</div>
            <ol style={{ margin: 0, paddingLeft: 24 }}>
              {scriptSuggestions.map(({ label, name, missing_files }) => (
                <li key={name} style={{ marginBottom: 8 }}>
                  <button
                    type="button"
                    className="cea-tool-suggestions-button"
                    onClick={() => onToolSelected?.(name)}
                  >
                    <b style={{ flex: 1 }}>{label}</b>
                    <ExternalLinkIcon />
                  </button>
                  <ProvideFiles paths={missing_files} />
                </li>
              ))}
            </ol>
          </div>
        }
        type="info"
        action={
          onRecheck ? (
            <Button icon={<RefreshIcon />} onClick={onRecheck}>
              Retry
            </Button>
          ) : null
        }
        showIcon
      />
    </div>
  );
};
