import {
  CloseOutlined,
  FileImageOutlined,
  FileSearchOutlined,
  PlusOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import {
  Input,
  Switch,
  Select,
  Tag,
  Divider,
  Button,
  Space,
  Upload,
  Form,
} from 'antd';
import { checkExist } from 'utils/file';
import { readCsvHeaderColumns } from 'utils/csv';
import { forwardRef, useCallback, useEffect, useRef, useState } from 'react';

import { isElectron, openDialog } from 'utils/electron';
import { SelectWithFileDialog } from 'features/scenario/components/CreateScenarioForms/FormInput';
import { getScenarioClient } from 'lib/api/axios';
import { scenarioHeaders } from 'lib/api/scenarioContext';
import { useMapStore } from 'features/map/stores/mapStore';
import BuildingsParameter from 'components/BuildingsParameter';

// Helper component to standardize Form.Item props
export const FormField = ({ name, help, children, ...props }) => {
  return (
    <Form.Item
      label={<b>{name}</b>}
      wrapperCol={{ offset: 1, span: 22 }}
      key={name}
      name={name}
      extra={<div style={{ fontSize: 12 }}>{help}</div>}
      {...props}
    >
      {children}
    </Form.Item>
  );
};

// Parameters of a tool that only mean something together: either all are set or
// none is. The backend enforces this too, but only once the job is running.
const ALL_OR_NONE_GROUPS = {
  emissions: [
    [
      'grid-decarbonise-reference-year',
      'grid-decarbonise-target-year',
      'grid-decarbonise-target-emission-factor',
    ],
  ],
};

const isBlank = (value) =>
  value === undefined || value === null || value === '';

const allOrNoneGroup = (toolName, name) =>
  ALL_OR_NONE_GROUPS[toolName]?.find((group) => group.includes(name));

// antd rule for a member of an all-or-none group: blank is only an error while
// another member of the group has a value.
const allOrNoneRule =
  (group, name) =>
  ({ getFieldValue }) => ({
    validator: (_, value) => {
      if (!isBlank(value)) return Promise.resolve();
      const filled = group.filter(
        (other) => other !== name && !isBlank(getFieldValue(other)),
      );
      if (filled.length === 0) return Promise.resolve();
      return Promise.reject(
        `Required because ${filled.join(', ')} is set. Fill this in, or clear ${filled.length > 1 ? 'them' : 'it'}.`,
      );
    },
  });

const getContrastTextColour = (hexColour) => {
  if (typeof hexColour !== 'string') return '#000000';

  const normalizedHex = hexColour.trim().replace('#', '');
  if (normalizedHex.length !== 6) return '#000000';

  const red = parseInt(normalizedHex.slice(0, 2), 16);
  const green = parseInt(normalizedHex.slice(2, 4), 16);
  const blue = parseInt(normalizedHex.slice(4, 6), 16);

  if (Number.isNaN(red) || Number.isNaN(green) || Number.isNaN(blue)) {
    return '#000000';
  }

  const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
  return luminance > 0.6 ? '#000000' : '#ffffff';
};

const useParameterAsyncValidation = ({
  needs_validation,
  toolName,
  name,
  form,
  nullable,
  scenarioContext,
}) => {
  const timerRef = useRef(null);
  const cancelRef = useRef(null);
  const cancelledRef = useRef({ value: false });

  // scenarioContext can be a fresh object literal every render (see Tool.jsx's
  // scenarioOverride), so key invalidation on its primitives, not its identity.
  const { project, scenarioName, childScenario } = scenarioContext ?? {};

  // A validation scheduled under the previous scenario must never land against the
  // newly-active one: mark it cancelled so its timeout/response is a no-op instead
  // of calling form.setFields or settling the validator promise late.
  useEffect(() => {
    return () => {
      cancelledRef.current.value = true;
      if (timerRef.current) clearTimeout(timerRef.current);
      if (cancelRef.current) cancelRef.current();
    };
  }, [project, scenarioName, childScenario]);

  const validator = useCallback(
    (_, fieldValue) => {
      if (!needs_validation || !toolName || !name) return Promise.resolve();

      if (
        nullable &&
        (fieldValue === null || fieldValue === undefined || fieldValue === '')
      )
        return Promise.resolve();

      // Cancel previous debounced validation so antd's
      // form.validateFields() never hangs on an orphaned promise.
      if (timerRef.current) clearTimeout(timerRef.current);
      if (cancelRef.current) cancelRef.current();

      const cancelled = { value: false };
      cancelledRef.current = cancelled;

      return new Promise((resolve, reject) => {
        cancelRef.current = resolve;
        timerRef.current = setTimeout(async () => {
          cancelRef.current = null;
          try {
            const formValues = form.getFieldsValue();
            const response = await getScenarioClient().post(
              `/tools/${toolName}/validate-field`,
              {
                parameter_name: name,
                value: fieldValue,
                form_values: formValues,
              },
              { headers: scenarioHeaders(scenarioContext) },
            );

            if (cancelled.value) return;

            if (response.data.valid) {
              const rawWarnings = response.data.warnings ?? [];
              const messages = rawWarnings
                .filter((w) => w.field === name)
                .map((w) => w.message);
              requestAnimationFrame(() => {
                if (!cancelled.value)
                  form.setFields([{ name, warnings: messages }]);
              });
              resolve();
            } else {
              reject(new Error(response.data.error));
            }
          } catch (error) {
            if (cancelled.value) return;
            const errorMessage =
              error?.response?.data?.error ||
              error?.message ||
              'Validation failed';
            reject(new Error(errorMessage));
          }
        }, 400);
      });
    },
    [needs_validation, toolName, name, form, nullable, scenarioContext],
  );

  return validator;
};

// Why a choice-backed parameter can legitimately have nothing to offer.
// Keyed by parameter `type`; falls back to the generic message below.
// The dropdown is scoped to the selected scenario, so "empty" almost always
// means "the feature that produces these hasn't been run here yet" — say so
// rather than leaving the user to guess.
const NO_CHOICES_MESSAGES = {
  GenerationParameter: 'No generations found. Run Optimisation first.',
  NetworkLayoutChoiceParameter:
    'No network layouts found in this scenario. Run Thermal Network Part 1: Layout first.',
  NetworkLayoutMultiChoiceParameter:
    'No network layouts found in this scenario. Run Thermal Network Part 1: Layout first.',
  ComponentMultiChoiceParameter:
    'No supply components found. Select a what-if scenario and scale first.',
};

// WhatIfNameChoiceParameter / WhatIfNameMultiChoiceParameter carry a `mode` (see
// WhatIfNameChoicesMixin, backend config.py) naming which what-if output the dropdown
// requires, so the "run this first" hint names the right tool instead of always
// pointing at Final Energy. `mode` is the literal underscored value from each
// parameter's `.mode` config key (final_energy, emissions, costs, heat_rejection) --
// match WHATIF_MODE_LABELS' keys to that, not a hyphenated/display form.
// `tool` must match the tool's `label` in the backend's scripts.yml.
const WHATIF_MODE_LABELS = {
  final_energy: {
    results: 'energy by carrier',
    tool: 'LCA Part 1: Energy by Carrier',
  },
  emissions: { results: 'GHG emissions', tool: 'LCA Part 2a: GHG Emissions' },
  costs: { results: 'costs', tool: 'LCA Part 2b: Costs' },
  heat_rejection: {
    results: 'heat rejection',
    tool: 'LCA Part 2c: Heat Rejection',
  },
};

const whatIfNoChoicesMessage = (mode) => {
  const { results, tool } =
    WHATIF_MODE_LABELS[mode] ?? WHATIF_MODE_LABELS.final_energy;
  return `No what-if scenarios with ${results} results found in this scenario. Run ${tool} first.`;
};

const noChoicesMessage = (type, mode) => {
  if (
    type === 'WhatIfNameChoiceParameter' ||
    type === 'WhatIfNameMultiChoiceParameter'
  ) {
    return whatIfNoChoicesMessage(mode);
  }
  return (
    NO_CHOICES_MESSAGES[type] ?? 'There are no valid choices for this input'
  );
};

const Parameter = ({
  parameter,
  form,
  toolName,
  disabled: paramDisabled,
  scenarioContext,
}) => {
  const {
    name,
    type,
    value,
    choices,
    nullable,
    help,
    needs_validation,
    mode,
    source_parameter,
  } = parameter;
  const { setFieldsValue } = form;
  const constructionColorMap = useMapStore(
    (state) => state.constructionColorMap,
  );

  const validatorAsync = useParameterAsyncValidation({
    needs_validation,
    toolName,
    name,
    form,
    nullable,
    scenarioContext,
  });

  switch (type) {
    case 'IntegerParameter':
    case 'RealParameter': {
      const stringValue = value !== null ? value.toString() : '';
      const group = allOrNoneGroup(toolName, name);
      const regex =
        type === 'IntegerParameter'
          ? /^-?([1-9][0-9]*|0)$/
          : /^-?([1-9][0-9]*|0)(\.\d+)?$/;
      return (
        <FormField
          name={name}
          help={help}
          rules={[
            {
              type: 'number',
              message: `Please enter an ${
                type === 'IntegerParameter' ? 'integer' : 'float'
              }`,
              transform: (num) => {
                if (
                  num === '' ||
                  (nullable && (num === null || num === undefined))
                )
                  return 0;
                return regex.test(num) ? Number(num) : NaN;
              },
            },
            ...(group ? [allOrNoneRule(group, name)] : []),
          ]}
          dependencies={group?.filter((other) => other !== name)}
          initialValue={stringValue}
        >
          <Input
            placeholder={nullable ? 'Leave blank for default' : null}
            disabled={paramDisabled}
          />
        </FormField>
      );
    }
    case 'PathParameter':
    case 'FileParameter': {
      const contentType = type == 'PathParameter' ? 'directory' : 'file';
      const filters =
        type == 'PathParameter'
          ? []
          : [
              {
                name,
                extensions: parameter?.extensions || [],
              },
            ];

      if (!isElectron()) return null;

      return (
        <FormField
          name={name}
          help={help}
          rules={[
            {
              validator: async (_, value) => {
                if (!value && nullable) return Promise.resolve();

                try {
                  await checkExist(value, contentType);
                  return Promise.resolve();
                } catch (error) {
                  return Promise.reject(`${value} is not a valid path`);
                }
              },
            },
          ]}
          initialValue={value}
          hasFeedback
        >
          <OpenDialogInput form={form} type={contentType} filters={filters} />
        </FormField>
      );
    }
    case 'InputFileParameter': {
      const extensions = (parameter?.extensions || []).map((ext) =>
        !isElectron() && ext === 'shp' ? 'zip' : ext,
      );

      const filters = [
        {
          name,
          extensions,
        },
      ];

      const inputComponent = isElectron() ? (
        <OpenDialogInput form={form} type="file" filters={filters} />
      ) : (
        <UploadDialogInput form={form} type="file" filters={filters} />
      );

      return (
        <FormField
          name={name}
          help={help}
          rules={[
            {
              required: !nullable,
              message: 'Please select a file',
            },
            {
              validator: async (_, value) => {
                if (!value && nullable) return Promise.resolve();

                if (!value) {
                  return Promise.reject('Please select a file');
                }

                // Check file extension if extensions are specified
                if (parameter?.extensions?.length > 0) {
                  const fileName = value instanceof File ? value.name : value;
                  const fileExtension = fileName
                    .split('.')
                    .pop()
                    ?.toLowerCase();
                  const allowedExtensions = parameter.extensions.map((ext) =>
                    ext.toLowerCase(),
                  );

                  if (!allowedExtensions.includes(fileExtension)) {
                    return Promise.reject(
                      `File must have one of these extensions: ${parameter.extensions.join(', ')}`,
                    );
                  }
                }

                return Promise.resolve();
              },
            },
          ]}
          initialValue={value}
        >
          {inputComponent}
        </FormField>
      );
    }
    case 'CsvColumnNameParameter': {
      return (
        <FormField
          name={name}
          help={help}
          rules={[
            {
              required: !nullable,
              message: 'Please select a column',
            },
            // A file without a column can't be read: the backend rejects it,
            // but only after the job has started.
            ({ getFieldValue }) => ({
              validator: (_, column) => {
                if (!source_parameter || !isBlank(column))
                  return Promise.resolve();
                if (isBlank(getFieldValue(source_parameter)))
                  return Promise.resolve();
                return Promise.reject(
                  `Select the column of the ${source_parameter} file to use`,
                );
              },
            }),
          ]}
          dependencies={source_parameter ? [source_parameter] : undefined}
          initialValue={value}
        >
          <CsvColumnSelect
            form={form}
            sourceParameter={source_parameter}
            nullable={nullable}
          />
        </FormField>
      );
    }
    case 'NetworkLayoutChoiceParameter':
    case 'DistrictSupplyTypeParameter':
    case 'ChoiceParameter':
    case 'PlantNodeParameter':
    case 'ScenarioNameParameter':
    case 'SingleBuildingParameter':
    case 'GenerationParameter':
    case 'SystemParameter':
    case 'ColumnChoiceParameter':
    case 'SubfolderChoiceParameter':
    case 'SolarPanelChoiceParameter': {
      const options = choices.map((choice) => ({
        label: choice,
        value: choice,
      }));

      const optionsValidator = (_, value) => {
        if (choices == null || choices.length === 0) {
          // Generations block the form even when nullable — running the tool
          // without one is never meaningful.
          if (type === 'GenerationParameter')
            return Promise.reject(NO_CHOICES_MESSAGES.GenerationParameter);

          if (!nullable) return Promise.reject(noChoicesMessage(type, mode));
          return Promise.resolve();
        }

        if (value == null || value === '') {
          if (!nullable) return Promise.reject('Select at least one choice');
          return Promise.resolve();
        }

        if (!choices.includes(value))
          return Promise.reject(`${value} is not a valid choice`);

        return Promise.resolve();
      };

      return (
        <FormField
          name={name}
          help={help}
          rules={[
            {
              validator: optionsValidator,
            },
          ]}
          initialValue={value}
        >
          <Select
            placeholder={nullable ? 'Nothing Selected' : 'Select a choice'}
            options={options}
            disabled={!choices.length}
            allowClear={nullable}
          />
        </FormField>
      );
    }
    case 'BuildingsParameter':
    case 'OptionalBuildingsParameter':
    case 'PathwayConstructBuildingsParameter':
    case 'PathwayDemolishBuildingsParameter': {
      return (
        <BuildingsParameter
          name={name}
          help={help}
          choices={choices}
          value={value}
          nullable={nullable}
          setFieldsValue={setFieldsValue}
          form={form}
        />
      );
    }
    case 'MultiChoiceParameter':
    case 'MultiChoiceFeedstockParameter':
    case 'MultiSystemParameter':
    case 'ColumnMultiChoiceParameter':
    case 'EnergyCarrierMultiChoiceParameter':
    case 'InterventionTemplateMultiChoiceParameter':
    case 'NetworkLayoutMultiChoiceParameter':
    case 'ScenarioNameMultiChoiceParameter':
    case 'SimulatedPathwayMultiChoiceParameter':
    case 'SubfolderMultiChoiceParameter':
    case 'WhatIfNameMultiChoiceParameter':
    case 'ComponentMultiChoiceParameter': {
      const options = choices.map((choice) => ({
        label: choice,
        value: choice,
      }));

      const emptyMessages = {
        NetworkLayoutMultiChoiceParameter:
          'Select at least one network layout.',
        WhatIfNameMultiChoiceParameter: 'Select at least one what-if scenario.',
      };

      const selectAll = (e) => {
        e.preventDefault();
        setFieldsValue({
          [name]: choices,
        });
      };

      const unselectAll = (e) => {
        e.preventDefault();
        setFieldsValue({
          [name]: [],
        });
      };

      return (
        <FormField
          name={name}
          help={help}
          rules={[
            {
              validator: (_, value) => {
                if (choices == null || choices.length === 0) {
                  if (!nullable)
                    return Promise.reject(noChoicesMessage(type, mode));
                  return Promise.resolve();
                }

                if (value === null) {
                  if (!nullable)
                    return Promise.reject('Select at least one choice');

                  return Promise.resolve();
                }

                if (!Array.isArray(value))
                  return Promise.reject('Value must be an array');

                if (!value.length) {
                  if (!nullable)
                    return Promise.reject(
                      emptyMessages[type] ?? 'Select at least one option.',
                    );
                  return Promise.resolve();
                }

                const invalidChoices = value.filter(
                  (choice) => !choices.includes(choice),
                );
                if (invalidChoices.length)
                  return Promise.reject(
                    `${invalidChoices.join(', ')} ${invalidChoices.length > 1 ? 'are not valid choices' : 'is not a valid choice'}`,
                  );

                return Promise.resolve();
              },
            },
          ]}
          initialValue={value}
        >
          <Select
            options={options}
            mode="multiple"
            tokenSeparators={[',']}
            style={{ width: '100%' }}
            placeholder={'Nothing Selected'}
            maxTagCount={10}
            disabled={paramDisabled}
            popupRender={(menu) => (
              <div>
                <div style={{ padding: '8px', textAlign: 'center' }}>
                  <Button onMouseDown={selectAll} style={{ width: '45%' }}>
                    Select All
                  </Button>
                  <Button onMouseDown={unselectAll} style={{ width: '45%' }}>
                    Unselect All
                  </Button>
                </div>
                <Divider style={{ margin: '4px 0' }} />
                {menu}
              </div>
            )}
          />
        </FormField>
      );
    }
    case 'StandardMultiChoiceParameter': {
      const hasMapColourData =
        constructionColorMap && Object.keys(constructionColorMap).length > 0;

      const options = choices.map((choice) => {
        const colour = hasMapColourData ? constructionColorMap?.[choice] : null;

        if (!colour) {
          return {
            label: choice,
            value: choice,
          };
        }

        return {
          label: (
            <span
              style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
            >
              <span
                style={{
                  width: 10,
                  height: 10,
                  backgroundColor: colour,
                  border: '1px solid rgba(0, 0, 0, 0.2)',
                  borderRadius: 2,
                  flexShrink: 0,
                }}
              />
              <span>{choice}</span>
            </span>
          ),
          value: choice,
        };
      });

      const selectAll = (e) => {
        e.preventDefault();
        setFieldsValue({
          [name]: choices,
        });
      };

      const unselectAll = (e) => {
        e.preventDefault();
        setFieldsValue({
          [name]: [],
        });
      };

      return (
        <FormField
          name={name}
          help={help}
          rules={[
            {
              validator: (_, value) => {
                if (value === null) {
                  if (nullable) return Promise.resolve();
                  return Promise.reject('Select at least one choice');
                }

                if (!Array.isArray(value)) {
                  return Promise.reject('Value must be an array');
                }

                const invalidChoices = value.filter(
                  (choice) => !choices.includes(choice),
                );
                if (invalidChoices.length) {
                  return Promise.reject(
                    `${invalidChoices.join(', ')} ${
                      invalidChoices.length > 1
                        ? 'are not valid choices'
                        : 'is not a valid choice'
                    }`,
                  );
                }

                return Promise.resolve();
              },
            },
          ]}
          initialValue={value}
        >
          <Select
            options={options}
            mode="multiple"
            tokenSeparators={[',']}
            style={{ width: '100%' }}
            optionFilterProp="value"
            placeholder="Nothing Selected"
            maxTagCount={10}
            tagRender={
              hasMapColourData
                ? ({ value: selectedValue, closable, onClose }) => {
                    const colour = constructionColorMap?.[selectedValue];

                    if (!colour) {
                      return (
                        <Tag
                          closable={closable}
                          onClose={onClose}
                          style={{ marginInlineEnd: 4 }}
                        >
                          {selectedValue}
                        </Tag>
                      );
                    }

                    return (
                      <Tag
                        closable={closable}
                        onClose={onClose}
                        style={{
                          marginInlineEnd: 4,
                          borderColor: colour,
                          backgroundColor: colour,
                          color: getContrastTextColour(colour),
                        }}
                      >
                        {selectedValue}
                      </Tag>
                    );
                  }
                : undefined
            }
            popupRender={(menu) => (
              <div>
                <div style={{ padding: '8px', textAlign: 'center' }}>
                  <Button onMouseDown={selectAll} style={{ width: '45%' }}>
                    Select All
                  </Button>
                  <Button onMouseDown={unselectAll} style={{ width: '45%' }}>
                    Unselect All
                  </Button>
                </div>
                <Divider style={{ margin: '4px 0' }} />
                {menu}
              </div>
            )}
          />
        </FormField>
      );
    }
    case 'DatabasePathParameter': {
      const { choices } = parameter;
      const options = Object.keys(choices).map((choice) => ({
        label: choice,
        value: choices[choice],
      }));
      return (
        <FormField name={name} help={help} initialValue={value}>
          <Select
            options={options}
            popupRender={(menu) => (
              <div>
                {menu}
                <Divider style={{ margin: '4px 0' }} />
                <OpenDialogButton
                  form={form}
                  type="directory"
                  id={name}
                  onChange={(value) => setFieldsValue({ [name]: value })}
                >
                  <PlusOutlined />
                  Browse for databases path
                </OpenDialogButton>
              </div>
            )}
          />
        </FormField>
      );
    }

    case 'WeatherPathParameter': {
      return (
        <FormField name={name} help={help} initialValue={value}>
          <SelectWithFileDialog
            placeholder="Choose an option from the dropdown"
            name="weather"
            type="file"
            filters={[{ name: 'Weather files', extensions: ['epw'] }]}
            options={[
              {
                label: 'Fetch from climate.onebuilding.org',
                value: 'climate.onebuilding.org',
              },
              {
                label: 'Generate a future weather file using pyepwmorph',
                value: 'pyepwmorph',
              },
            ]}
          >
            <div style={{ display: 'flex', gap: 8, alignItems: 'left' }}>
              <FileSearchOutlined />
              Import .epw file
            </div>
          </SelectWithFileDialog>
        </FormField>
      );
    }
    case 'BooleanParameter':
      return (
        <FormField
          name={name}
          help={help}
          initialValue={value}
          valuePropName="checked"
        >
          <Switch disabled={paramDisabled} />
        </FormField>
      );

    // Plot Context is not editable for now
    case 'PlotContextParameter': {
      return (
        <FormField
          name={name}
          help={help}
          initialValue={value}
          getValueProps={(value) => ({
            value: value
              ? Object.keys(value)
                  .map((key) => `${key}: ${value[key]}`)
                  .join(', ')
              : '',
          })}
        >
          <Input disabled />
        </FormField>
      );
    }

    case 'NetworkLayoutNameParameter': {
      return (
        <FormField
          name={name}
          help={help}
          initialValue={value}
          rules={paramDisabled ? [] : [{ validator: validatorAsync }]}
          validateTrigger={['onChange', 'onBlur']}
          dependencies={parameter.depends_on || []}
          hasFeedback={!paramDisabled}
        >
          <Input
            placeholder="Enter a name for the network"
            disabled={paramDisabled}
          />
        </FormField>
      );
    }

    case 'WhatIfNameParameter': {
      return (
        <FormField
          name={name}
          help={help}
          initialValue={value}
          rules={paramDisabled ? [] : [{ validator: validatorAsync }]}
          validateTrigger={['onChange', 'onBlur']}
          dependencies={parameter.depends_on || []}
          hasFeedback={!paramDisabled}
        >
          <Input
            placeholder="Enter a name for the what-if scenario"
            disabled={paramDisabled}
          />
        </FormField>
      );
    }

    case 'StringParameter':
    default:
      if (type !== 'StringParameter') {
        console.warn(`Unsupported parameter type: ${type}`);
      }

      return (
        <FormField
          name={name}
          help={help}
          initialValue={value}
          {...(needs_validation && {
            rules: [{ validator: validatorAsync }],
            validateTrigger: 'onBlur',
            dependencies: parameter.depends_on || [],
            hasFeedback: true,
          })}
        >
          <Input placeholder={nullable ? 'Leave blank for default' : null} />
        </FormField>
      );
  }
};

const UploadInput = (props) => {
  const { children, onChange, ...rest } = props;

  const handlePreview = async (file) => {
    console.log(file);
  };

  // TODO: Add support for multiple files
  return (
    <Upload
      showUploadList={false}
      onPreview={handlePreview}
      beforeUpload={(file) => {
        onChange(file);
        return false; // Prevent automatic upload
      }}
      {...rest}
    >
      <Button block>{children}</Button>
    </Upload>
  );
};

const convertFiltersToExtensions = (filters) => {
  return filters
    .map((filter) =>
      filter.extensions && Array.isArray(filter.extensions)
        ? filter.extensions.map((ext) => `.${ext}`).join(',')
        : '',
    )
    .filter((str) => str !== '')
    .join(',');
};

export const OpenDialogInput = forwardRef(
  ({ form, name, type, onChange, filters = [], value, ...rest }, ref) => {
    const _value = value instanceof File ? value.name : value;

    return (
      <Space.Compact block style={{ paddingBottom: 3 }}>
        <Input
          ref={ref}
          style={{ width: '100%' }}
          value={_value}
          {...rest}
          readOnly
        />
        <Button
          type="primary"
          style={{ width: 60 }}
          icon={<FileSearchOutlined />}
          onClick={async () => {
            // TODO: Remove need for form
            const path = await openDialog(form, type, filters, name);
            onChange?.(path);
            form?.validateFields([name]);
          }}
        />
      </Space.Compact>
    );
  },
);
OpenDialogInput.displayName = 'OpenDialogInput';

export const UploadDialogInput = ({
  form,
  name,
  type,
  onChange,
  filters = [],
  children,
  value,
  ...rest
}) => {
  // Anything other than a File or a path string (e.g. a stale serialised File object) counts
  // as "no file chosen" rather than being rendered as a React child.
  const _value = value instanceof File ? value.name : value;
  const hasFile = value instanceof File || (typeof value === 'string' && value);
  const extensions = convertFiltersToExtensions(filters);

  if (isElectron()) return <div>Upload not supported</div>;

  if (!hasFile)
    return (
      <UploadInput
        form={form}
        name={name}
        onChange={onChange}
        type={type}
        accept={extensions}
        style={{ width: '100%' }}
        {...rest}
      >
        {children || (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <UploadOutlined /> Upload File
          </div>
        )}
      </UploadInput>
    );

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <FileImageOutlined />
      <div
        style={{
          flex: 1,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {_value}
      </div>
      <Button
        icon={<CloseOutlined />}
        aria-label="Clear file selection"
        onClick={() => onChange?.('')}
        danger
      />
    </div>
  );
};
UploadDialogInput.displayName = 'UploadDialogInput';

// Column-name picker paired with a sibling InputFileParameter CSV upload
// (`sourceParameter`, from CsvColumnNameParameter.source-parameter in default.config -- see
// cea/analysis/lca/CLAUDE.md's "Grid Emission Intensity Override"). Reads the header row
// client-side from the sibling field's selected File (web upload mode only -- see
// utils/csv.js) so the user picks a real column name instead of typing one blind. Falls back
// to a free-text input when there's nothing to parse yet: no file chosen, an Electron file
// path rather than a browser File object, or a parse failure. The backend still validates the
// final choice against the actual file when the job runs.
export const CsvColumnSelect = ({
  form,
  sourceParameter,
  value,
  onChange,
  nullable,
}) => {
  const sourceValue = Form.useWatch(
    sourceParameter ?? '__no_source_parameter__',
    form,
  );
  const [csvState, setCsvState] = useState({ file: null, columns: [] });
  const isFile = sourceValue instanceof File;

  useEffect(() => {
    if (!isFile) return undefined;
    let cancelled = false;

    readCsvHeaderColumns(sourceValue)
      .then((cols) => {
        if (!cancelled) setCsvState({ file: sourceValue, columns: cols });
      })
      .catch((e) => {
        console.error('Could not read CSV header for column preview:', e);
        if (!cancelled) setCsvState({ file: sourceValue, columns: [] });
      });

    return () => {
      cancelled = true;
    };
  }, [isFile, sourceValue]);

  const columns =
    isFile && csvState.file === sourceValue ? csvState.columns : [];

  if (columns.length === 0) {
    return (
      <Input
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder="Upload the CSV above to see column names"
      />
    );
  }

  return (
    <Select
      value={value || undefined}
      onChange={onChange}
      options={columns.map((column) => ({ label: column, value: column }))}
      placeholder={nullable ? 'Nothing Selected' : 'Select a column'}
      allowClear={nullable}
      showSearch
    />
  );
};
CsvColumnSelect.displayName = 'CsvColumnSelect';

export const OpenDialogButton = ({
  form,
  name,
  type,
  filters = [],
  children,
  buttonType = 'default',
  onChange,
  ...rest
}) => {
  if (!isElectron()) {
    const extensions = convertFiltersToExtensions(filters);

    return (
      <UploadInput
        form={form}
        name={name}
        onChange={onChange}
        type={type}
        accept={extensions}
        {...rest}
      >
        {children}
      </UploadInput>
    );
  } else {
    return (
      <Button
        type={buttonType}
        style={{ width: '100%' }}
        onClick={async () => {
          // TODO: Remove need for form
          const path = await openDialog(form, type, filters, name);
          onChange?.(path);
          form?.validateFields([name]);
        }}
      >
        {children}
      </Button>
    );
  }
};

export default Parameter;
