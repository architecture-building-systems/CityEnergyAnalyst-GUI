import { Alert } from 'antd';
import { ToolError } from './ToolError';
import { MissingInputs } from './MissingInputs';
import { ScriptSuggestions } from './ScriptSuggestions';

export const ToolValidationMessages = ({
  toolError,
  inputError,
  onRecheck,
  changes,
  isChecking,
  onToolSelected,
}) => {
  const scriptSuggestions = inputError?.script_suggestions;
  const missingInputs = inputError?.missing_inputs;

  return (
    <>
      <ToolError error={toolError} onRecheck={onRecheck} />

      {inputError != null && !scriptSuggestions && !missingInputs && (
        <ToolError
          title="Unable to check inputs"
          error={inputError}
          onRecheck={onRecheck}
        />
      )}

      {changes && (
        <Alert
          title="Unsaved changes detected."
          description="Save or discard before proceeding."
          type="warning"
          showIcon
        />
      )}

      <MissingInputs missingInputs={missingInputs} onRecheck={onRecheck} />

      <ScriptSuggestions
        onToolSelected={onToolSelected}
        loading={isChecking}
        scriptSuggestions={scriptSuggestions}
        // MissingInputs already has a retry button
        onRecheck={missingInputs ? undefined : onRecheck}
      />
    </>
  );
};
