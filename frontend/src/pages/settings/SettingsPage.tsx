import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  AlertTriangle,
  Building2,
  Database,
  Download,
  FileText,
  Landmark,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import {
  ConfirmDialog,
  FormInput,
  FormSelect,
  FormTextarea,
  PageHeader,
  type SelectOption,
} from '../../components';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import * as api from '../../services/api';
import type { CompanySettings } from '../../types';
import { downloadJsonFile } from '../../utils/csvExport';
import { formatDateTime } from '../../utils/formatters';
import { getGstStateCode, INDIAN_STATES } from '../../utils/indianStates';
import {
  isValidEmail,
  isValidGstin,
  isValidIfsc,
} from '../../utils/validators';

type SettingsTab = 'company' | 'data';

interface SettingsFormState {
  companyName: string;
  address: string;
  state: string;
  gstin: string;
  phone: string;
  email: string;
  website: string;
  logoUrl: string;
  bankName: string;
  bankAccountName: string;
  bankAccountNumber: string;
  bankIfsc: string;
  bankBranch: string;
  defaultPaymentTerms: string;
  defaultDeliveryTerms: string;
  defaultTermsAndConditions: string;
  quotationValidityDays: string;
}

type SettingsErrors = Partial<Record<keyof SettingsFormState, string>>;

const MAX_LOGO_BYTES = 1024 * 1024; // 1 MB

const STATE_OPTIONS: SelectOption[] = INDIAN_STATES.map((s) => ({
  value: s.name,
  label: `${s.name} (${s.gstCode})`,
}));

function mapSettingsToForm(settings: CompanySettings): SettingsFormState {
  return {
    companyName: settings.companyName ?? '',
    address:
      settings.address ||
      [settings.addressLine1, settings.addressLine2, settings.city, settings.pincode]
        .filter(Boolean)
        .join(', '),
    state: settings.state ?? '',
    gstin: settings.gstin ?? '',
    phone: settings.phone ?? '',
    email: settings.email ?? '',
    website: settings.website ?? '',
    logoUrl: settings.logoUrl ?? '',
    bankName: settings.bankName ?? '',
    bankAccountName: settings.bankAccountName ?? '',
    bankAccountNumber: settings.bankAccountNumber ?? '',
    bankIfsc: settings.bankIfsc ?? '',
    bankBranch: settings.bankBranch ?? '',
    defaultPaymentTerms: settings.defaultPaymentTerms ?? '',
    defaultDeliveryTerms: settings.defaultDeliveryTerms ?? '',
    defaultTermsAndConditions: settings.defaultTermsAndConditions ?? '',
    quotationValidityDays: String(settings.quotationValidityDays ?? 30),
  };
}

export function SettingsPage() {
  const { refreshUser } = useAuth();
  const { success, error: showError } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const initialTab: SettingsTab =
    searchParams.get('tab') === 'data' ? 'data' : 'company';
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [form, setForm] = useState<SettingsFormState | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string>('');
  const [errors, setErrors] = useState<SettingsErrors>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isExportingData, setIsExportingData] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [isResettingData, setIsResettingData] = useState(false);

  const handleTabChange = (tab: SettingsTab) => {
    setActiveTab(tab);
    const next = new URLSearchParams(searchParams);
    if (tab === 'data') {
      next.set('tab', 'data');
    } else {
      next.delete('tab');
    }
    setSearchParams(next, { replace: true });
  };

  const loadSettings = useCallback(async () => {
    setIsLoading(true);
    try {
      const settings = await api.getSettings();
      setForm(mapSettingsToForm(settings));
      setLastUpdatedAt(settings.updatedAt);
    } catch (err) {
      showError(
        'Failed to load company settings',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const gstStateCode = useMemo(
    () => (form?.state ? getGstStateCode(form.state) : ''),
    [form?.state]
  );

  const updateField = <K extends keyof SettingsFormState>(
    field: K,
    value: SettingsFormState[K]
  ) => {
    setForm((prev) => (prev ? { ...prev, [field]: value } : prev));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const handleLogoUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrors((prev) => ({
        ...prev,
        logoUrl: 'Please select a valid image file (PNG, JPG, SVG, or WebP).',
      }));
      return;
    }

    if (file.size > MAX_LOGO_BYTES) {
      setErrors((prev) => ({
        ...prev,
        logoUrl: 'Logo image must be smaller than 1 MB.',
      }));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateField('logoUrl', reader.result);
      }
    };
    reader.onerror = () => {
      setErrors((prev) => ({
        ...prev,
        logoUrl: 'Unable to read the selected image file.',
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveLogo = () => {
    updateField('logoUrl', '');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const validate = (data: SettingsFormState): SettingsErrors => {
    const nextErrors: SettingsErrors = {};

    if (!data.companyName.trim()) {
      nextErrors.companyName = 'Company name is required.';
    }
    if (!data.address.trim()) {
      nextErrors.address = 'Registered address is required.';
    }
    if (!data.state) {
      nextErrors.state = 'Please select a state.';
    }
    if (!data.gstin.trim()) {
      nextErrors.gstin = 'GSTIN is required.';
    } else if (!isValidGstin(data.gstin)) {
      nextErrors.gstin = 'Enter a valid 15-character GSTIN (e.g., 27AABCB4829K1Z5).';
    }
    if (!data.phone.trim()) {
      nextErrors.phone = 'Phone number is required.';
    }
    if (!data.email.trim()) {
      nextErrors.email = 'Company email is required.';
    } else if (!isValidEmail(data.email)) {
      nextErrors.email = 'Please enter a valid email address.';
    }
    if (data.bankIfsc.trim() && !isValidIfsc(data.bankIfsc)) {
      nextErrors.bankIfsc = 'Enter a valid 11-character IFSC code (e.g., HDFC0000142).';
    }

    const validityNum = Number(data.quotationValidityDays);
    if (!Number.isInteger(validityNum) || validityNum < 1 || validityNum > 365) {
      nextErrors.quotationValidityDays = 'Enter a whole number between 1 and 365 days.';
    }

    return nextErrors;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form) return;

    const validationErrors = validate(form);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      showError('Validation error', 'Please review the highlighted fields before saving.');
      return;
    }

    setIsSaving(true);
    try {
      const updated = await api.updateSettings({
        companyName: form.companyName.trim(),
        address: form.address.trim(),
        state: form.state,
        stateCode: getGstStateCode(form.state),
        gstin: form.gstin.trim().toUpperCase(),
        phone: form.phone.trim(),
        email: form.email.trim().toLowerCase(),
        website: form.website.trim(),
        logoUrl: form.logoUrl,
        bankName: form.bankName.trim(),
        bankAccountName: form.bankAccountName.trim(),
        bankAccountNumber: form.bankAccountNumber.trim(),
        bankIfsc: form.bankIfsc.trim().toUpperCase(),
        bankBranch: form.bankBranch.trim(),
        defaultPaymentTerms: form.defaultPaymentTerms.trim(),
        defaultDeliveryTerms: form.defaultDeliveryTerms.trim(),
        defaultTermsAndConditions: form.defaultTermsAndConditions.trim(),
        quotationValidityDays: Number(form.quotationValidityDays),
      });

      setForm(mapSettingsToForm(updated));
      setLastUpdatedAt(updated.updatedAt);
      success(
        'Settings saved',
        'Company profile, bank details, and quotation defaults have been updated.'
      );
    } catch (err) {
      showError(
        'Save failed',
        err instanceof Error ? err.message : 'Unable to save company settings.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportAllData = async () => {
    setIsExportingData(true);
    try {
      const jsonContent = await api.exportAllDataJson();
      const stamp = new Date().toISOString().slice(0, 10);
      downloadJsonFile(`leadquote-backup-${stamp}.json`, jsonContent);
      success(
        'Data exported',
        'Downloaded full LeadQuote JSON backup (user passwords excluded).'
      );
    } catch (err) {
      showError(
        'Export failed',
        err instanceof Error ? err.message : 'Unable to export application data.'
      );
    } finally {
      setIsExportingData(false);
    }
  };

  const handleResetDemoData = async () => {
    setIsResettingData(true);
    try {
      await api.resetDemoData({ preserveAdminSession: true });
      await refreshUser();
      await loadSettings();
      setConfirmResetOpen(false);
      success(
        'Demo data reset',
        'All records, settings, and workflows have been restored to the initial demo dataset.'
      );
    } catch (err) {
      showError(
        'Reset failed',
        err instanceof Error ? err.message : 'Unable to reset demo data.'
      );
    } finally {
      setIsResettingData(false);
    }
  };

  if (isLoading || !form) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Company Settings"
          description="Organization identity, GST details, bank account, and quotation PDF defaults."
          breadcrumbs={[
            { label: 'LeadQuote', to: '/dashboard' },
            { label: 'Settings' },
          ]}
        />
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 animate-pulse">
          <div className="h-5 w-48 rounded bg-slate-200" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="h-10 rounded bg-slate-100" />
            <div className="h-10 rounded bg-slate-100" />
            <div className="h-20 sm:col-span-2 rounded bg-slate-100" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Organization identity, GST registration, bank details, quotation defaults, and workspace data management."
        breadcrumbs={[
          { label: 'LeadQuote', to: '/dashboard' },
          { label: 'Settings' },
        ]}
        actions={
          activeTab === 'company' ? (
            <div className="flex items-center gap-3">
              {lastUpdatedAt && (
                <span className="hidden text-xs text-slate-500 sm:inline tabular-nums">
                  Last saved: {formatDateTime(lastUpdatedAt)}
                </span>
              )}
              <button
                type="submit"
                form="company-settings-form"
                disabled={isSaving}
                className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>{isSaving ? 'Saving...' : 'Save Settings'}</span>
              </button>
            </div>
          ) : undefined
        }
      />

      {/* Settings Tabs */}
      <div className="border-b border-slate-200">
        <nav
          className="-mb-px flex gap-1 overflow-x-auto"
          aria-label="Settings sections"
        >
          <button
            type="button"
            onClick={() => handleTabChange('company')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
              activeTab === 'company'
                ? 'border-brand-700 text-brand-700'
                : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
            }`}
          >
            <Building2 className="h-4 w-4" aria-hidden="true" />
            <span>Company &amp; Defaults</span>
          </button>
          <button
            type="button"
            onClick={() => handleTabChange('data')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
              activeTab === 'data'
                ? 'border-brand-700 text-brand-700'
                : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
            }`}
          >
            <Database className="h-4 w-4" aria-hidden="true" />
            <span>Data</span>
          </button>
        </nav>
      </div>

      {activeTab === 'data' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center gap-3 border-b border-slate-200 px-6 py-4">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                <Download className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Export All Data (JSON)
                </h2>
                <p className="text-xs text-slate-500">
                  Download a complete JSON snapshot of users, clients, leads, follow-ups, requests, quotations, approvals, negotiations, activity logs, and company settings.
                </p>
              </div>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm text-slate-600">
                Use this backup for archival or migration. Sensitive user password hashes are automatically omitted from the exported JSON file.
              </p>
              <button
                type="button"
                onClick={() => void handleExportAllData()}
                disabled={isExportingData}
                className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:opacity-50"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isExportingData ? 'Exporting...' : 'Export all data (JSON)'}
                </span>
              </button>
            </div>
          </section>

          <section className="rounded-xl border border-rose-200 bg-white">
            <div className="flex items-center gap-3 border-b border-rose-100 bg-rose-50/40 px-6 py-4 rounded-t-xl">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-100 text-rose-700">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Reset Demo Data
                </h2>
                <p className="text-xs text-slate-600">
                  Restore the workspace to its original seeded demo dataset.
                </p>
              </div>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm text-slate-600">
                This will permanently replace all custom clients, leads, follow-ups, quotation requests, quotations, approval logs, negotiations, and settings changes in this browser with the factory demo data. You will remain signed in as Super Admin.
              </p>
              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                disabled={isResettingData}
                className="inline-flex items-center gap-2 rounded-lg border border-rose-300 bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 focus-visible:ring-offset-2 disabled:opacity-50"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isResettingData ? 'Resetting...' : 'Reset demo data'}
                </span>
              </button>
            </div>
          </section>
        </div>
      ) : (
        <form
          id="company-settings-form"
          onSubmit={handleSubmit}
          className="space-y-6"
          noValidate
        >

      {/* Section 1: Company Profile & Branding */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center gap-3 border-b border-slate-200 px-6 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
            <Building2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Company Information & Branding
            </h2>
            <p className="text-xs text-slate-500">
              Displayed on the letterhead and header of exported quotation PDFs.
            </p>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {/* Logo Upload */}
          <div className="flex flex-col gap-4 border-b border-slate-100 pb-5 sm:flex-row sm:items-center">
            <div className="flex h-20 w-36 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-300 bg-slate-50 p-2">
              {form.logoUrl ? (
                <img
                  src={form.logoUrl}
                  alt="Company logo preview"
                  className="max-h-full max-w-full object-contain"
                />
              ) : (
                <span className="text-center text-xs text-slate-400">
                  No logo uploaded
                </span>
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <p className="text-sm font-medium text-slate-900">Company Logo</p>
                <p className="text-xs text-slate-500">
                  PNG, JPG, SVG, or WebP up to 1 MB. Stored as base64 for offline PDF generation.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  ref={fileInputRef}
                  id="company-logo-upload"
                  type="file"
                  accept="image/png,image/jpeg,image/svg+xml,image/webp"
                  onChange={handleLogoUpload}
                  className="sr-only"
                />
                <label
                  htmlFor="company-logo-upload"
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{form.logoUrl ? 'Replace Logo' : 'Upload Logo'}</span>
                </label>
                {form.logoUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveLogo}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
              {errors.logoUrl && (
                <p role="alert" className="text-xs text-rose-600">
                  {errors.logoUrl}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormInput
              label="Company Name"
              required
              placeholder="e.g., Bharat Precision Industrial Systems Pvt. Ltd."
              value={form.companyName}
              onChange={(e) => updateField('companyName', e.target.value)}
              error={errors.companyName}
            />

            <FormInput
              label="GSTIN"
              required
              maxLength={15}
              placeholder="e.g., 27AABCB4829K1Z5"
              value={form.gstin}
              onChange={(e) => updateField('gstin', e.target.value.toUpperCase())}
              error={errors.gstin}
              className="font-mono uppercase"
              helperText="15-character Goods & Services Tax Identification Number"
            />

            <FormTextarea
              label="Registered Address"
              required
              rows={2}
              placeholder="Plot/Building, Street, Industrial Area, City, Pincode"
              value={form.address}
              onChange={(e) => updateField('address', e.target.value)}
              error={errors.address}
              containerClassName="sm:col-span-2"
            />

            <FormSelect
              label="State"
              required
              placeholder="Select Indian state / union territory"
              options={STATE_OPTIONS}
              value={form.state}
              onChange={(e) => updateField('state', e.target.value)}
              error={errors.state}
              helperText={
                gstStateCode
                  ? `GST State Code: ${gstStateCode} (determines CGST/SGST vs IGST)`
                  : 'Used to determine intra-state vs inter-state GST on quotations'
              }
            />

            <FormInput
              label="Phone"
              required
              placeholder="e.g., +91 22 4890 6200"
              value={form.phone}
              onChange={(e) => updateField('phone', e.target.value)}
              error={errors.phone}
            />

            <FormInput
              label="Email"
              type="email"
              required
              placeholder="e.g., sales@company.in"
              value={form.email}
              onChange={(e) => updateField('email', e.target.value)}
              error={errors.email}
            />

            <FormInput
              label="Website"
              type="url"
              placeholder="https://company.in"
              value={form.website}
              onChange={(e) => updateField('website', e.target.value)}
              error={errors.website}
            />
          </div>
        </div>
      </section>

      {/* Section 2: Bank Details */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center gap-3 border-b border-slate-200 px-6 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
            <Landmark className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Bank Details
            </h2>
            <p className="text-xs text-slate-500">
              Printed in the NEFT / RTGS payment section of quotations and proforma invoices.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 p-6 sm:grid-cols-2 lg:grid-cols-3">
          <FormInput
            label="Bank Name"
            placeholder="e.g., HDFC Bank Ltd."
            value={form.bankName}
            onChange={(e) => updateField('bankName', e.target.value)}
          />

          <FormInput
            label="Account Name"
            placeholder="Account holder / company legal name"
            value={form.bankAccountName}
            onChange={(e) => updateField('bankAccountName', e.target.value)}
          />

          <FormInput
            label="Account Number"
            placeholder="e.g., 50200048192045"
            value={form.bankAccountNumber}
            onChange={(e) => updateField('bankAccountNumber', e.target.value)}
            className="font-mono"
          />

          <FormInput
            label="IFSC Code"
            maxLength={11}
            placeholder="e.g., HDFC0000142"
            value={form.bankIfsc}
            onChange={(e) => updateField('bankIfsc', e.target.value.toUpperCase())}
            error={errors.bankIfsc}
            className="font-mono uppercase"
          />

          <FormInput
            label="Branch"
            placeholder="e.g., Vashi Sector 17, Navi Mumbai"
            value={form.bankBranch}
            onChange={(e) => updateField('bankBranch', e.target.value)}
            containerClassName="sm:col-span-2"
          />
        </div>
      </section>

      {/* Section 3: Default Quotation Terms */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center gap-3 border-b border-slate-200 px-6 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
            <FileText className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Default Quotation Terms
            </h2>
            <p className="text-xs text-slate-500">
              Pre-filled automatically whenever a new quotation is drafted.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 p-6 sm:grid-cols-2">
          <FormInput
            label="Default Quotation Validity (Days)"
            type="number"
            min={1}
            max={365}
            required
            value={form.quotationValidityDays}
            onChange={(e) => updateField('quotationValidityDays', e.target.value)}
            error={errors.quotationValidityDays}
            className="tabular-nums"
            helperText="Number of calendar days a quotation stays valid from its issue date"
          />

          <div className="hidden sm:block" />

          <FormTextarea
            label="Default Payment Terms"
            rows={3}
            placeholder="e.g., 30% advance with PO, 70% prior to dispatch..."
            value={form.defaultPaymentTerms}
            onChange={(e) => updateField('defaultPaymentTerms', e.target.value)}
          />

          <FormTextarea
            label="Default Delivery Terms"
            rows={3}
            placeholder="e.g., Ex-Works Navi Mumbai within 4–6 weeks..."
            value={form.defaultDeliveryTerms}
            onChange={(e) => updateField('defaultDeliveryTerms', e.target.value)}
          />

          <FormTextarea
            label="Default Terms & Conditions"
            rows={5}
            placeholder="Enter standard commercial, GST, warranty, and jurisdiction clauses..."
            value={form.defaultTermsAndConditions}
            onChange={(e) =>
              updateField('defaultTermsAndConditions', e.target.value)
            }
            containerClassName="sm:col-span-2"
          />
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-200 bg-slate-50/70 px-6 py-4 rounded-b-xl">
          <button
            type="button"
            onClick={() => void loadSettings()}
            disabled={isSaving}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            Discard Changes
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:opacity-50"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            <span>{isSaving ? 'Saving...' : 'Save Settings'}</span>
          </button>
        </div>
      </section>
        </form>
      )}

      <ConfirmDialog
        isOpen={confirmResetOpen}
        onClose={() => {
          if (!isResettingData) setConfirmResetOpen(false);
        }}
        onConfirm={() => void handleResetDemoData()}
        title="Reset all demo data?"
        message="All clients, leads, follow-ups, quotation requests, quotations, approvals, negotiations, and settings edits will be replaced with the original demo dataset. This action cannot be undone."
        confirmLabel="Yes, Reset Demo Data"
        variant="danger"
        isLoading={isResettingData}
      />
    </div>
  );
}
