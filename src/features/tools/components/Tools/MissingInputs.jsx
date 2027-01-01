import { Alert, Button } from 'antd';
import { RefreshIcon } from 'assets/icons';

/** Missing files that no script creates, as returned by `/tools/{tool}/check`. */
export const MissingInputs = ({ missingInputs, onRecheck }) => {
  if (!missingInputs?.length) return null;

  return (
    <Alert
      className="cea-tool-error animate-fade-in"
      title="Missing input files"
      description={
        <>
          <div>Add these files to the scenario before running:</div>
          <ul style={{ margin: 0, paddingLeft: 16 }}>
            {missingInputs.map(({ name, path }) => (
              <li key={name} style={{ overflowWrap: 'anywhere' }}>
                {path}
              </li>
            ))}
          </ul>
        </>
      }
      type="error"
      action={
        onRecheck ? (
          <Button icon={<RefreshIcon />} onClick={onRecheck}>
            Retry
          </Button>
        ) : null
      }
    />
  );
};
