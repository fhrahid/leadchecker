'use client';

import { useState, useEffect } from 'react';

// ==========================================================================
// TEST CASE PRESETS — One-click load for testing all pipeline paths
// ==========================================================================
const TEST_CASES = {
  hot: {
    label: '🔥 Hot Lead',
    description: 'Decision maker, clear budget, urgent timeline',
    structured: {
      full_name: 'Jordan Ellis',
      email: 'jordan.ellis@examplecorp.com',
      company_name: 'Example Corp',
      job_title: 'Operations Manager',
      phone: '555-0199',
      company_size: '11-50',
      budget_range: '$5k-$15k/mo',
      message: 'We are drowning in manual data entry across three different tools and need to automate onboarding before headcount doubles next quarter.'
    }
  },
  warm: {
    label: '🟡 Warm Lead',
    description: 'Some signals but no urgency or clear budget',
    structured: {
      full_name: 'Sarah Chen',
      email: 'sarah@midmarket.io',
      company_name: 'MidMarket Solutions',
      job_title: 'Product Lead',
      phone: '',
      company_size: '51-200',
      budget_range: 'Unknown',
      message: 'We are exploring options for workflow automation across our sales and support teams. No immediate deadline but want to understand what is possible and get a demo scheduled sometime.'
    }
  },
  cold: {
    label: '🔵 Cold Lead',
    description: 'Student/research inquiry, no budget or authority',
    structured: {
      full_name: 'Alex Rivers',
      email: 'alex@university.edu',
      company_name: '',
      job_title: 'Student',
      phone: '',
      company_size: '1-10',
      budget_range: 'Unknown',
      message: 'I am a college student doing research on automation tools for a class project. Can you send me some brochures or case studies to reference?'
    }
  },
  lowContext: {
    label: '⚪ Low-Context',
    description: 'Message under 10 chars — skips AI, instant Cold',
    structured: {
      full_name: 'Quick Ping',
      email: 'ping@test.com',
      company_name: '',
      job_title: '',
      phone: '',
      company_size: '',
      budget_range: '',
      message: 'hi'
    }
  },
  invalid: {
    label: '❌ Invalid',
    description: 'Missing required email — triggers validation error',
    structured: {
      full_name: 'Bad Lead',
      email: '',
      company_name: 'Ghost Inc',
      job_title: '',
      phone: '',
      company_size: '',
      budget_range: '',
      message: 'This should fail validation because the email field is missing.'
    }
  }
};

const PLAIN_TEXT_TESTS = {
  rawEmail: {
    label: '✨ Full Email',
    description: 'Unstructured email — AI extracts all fields',
    text: `Hi! I'm Jordan Ellis, working as the Operations Manager at Example Corp. You can reach me at jordan.ellis@examplecorp.com or 555-0199.

Our company size is around 11-50 people, and we have a monthly budget of about $5k-$15k/mo.

Right now, we are drowning in manual data entry across three different tools and need to automate onboarding before headcount doubles next quarter. Can you help us?`
  },
  rawLowContext: {
    label: '⚪ Raw Short',
    description: 'Short raw text — triggers low-context path',
    text: 'hey info@co.co'
  }
};

const BATCH_SAMPLES = {
  json: {
    label: '📋 JSON Array',
    description: 'Mixed batch: Hot + Cold + Low-Context',
    value: JSON.stringify([
      {
        full_name: 'Jordan Ellis',
        email: 'jordan@examplecorp.com',
        company_name: 'Example Corp',
        job_title: 'Operations Manager',
        company_size: '11-50',
        budget_range: '$5k-$15k/mo',
        message: 'We need to automate onboarding urgently before headcount doubles next quarter. Manual data entry is killing productivity across three tools.'
      },
      {
        full_name: 'Alex Rivers',
        email: 'alex@university.edu',
        job_title: 'Student',
        message: 'Researching automation tools for a class project. Can you send some case studies?'
      },
      {
        full_name: 'Quick Ping',
        email: 'ping@test.com',
        message: 'hi'
      }
    ], null, 2)
  },
  csv: {
    label: '📊 CSV',
    description: 'Comma-separated with header row',
    value: `full_name,email,company_name,job_title,company_size,budget_range,message
Jordan Ellis,jordan@examplecorp.com,Example Corp,Operations Manager,11-50,$5k-$15k/mo,We need to automate onboarding before headcount doubles next quarter
Sarah Chen,sarah@midmarket.io,MidMarket Solutions,Product Lead,51-200,Unknown,Exploring workflow automation options for our sales and support teams
Quick Ping,ping@test.com,,,,,hi`
  },
  rawText: {
    label: '📝 Raw Text',
    description: 'Text blocks separated by --- (AI extracts)',
    value: `Hi! I'm Jordan Ellis from Example Corp. I'm the Operations Manager and my email is jordan@examplecorp.com. We have 11-50 employees and a budget of $5k-$15k/mo. We are drowning in manual data entry and need to automate onboarding before our headcount doubles next quarter.
---
Hello, I'm Alex Rivers, a student at State University (alex@university.edu). I'm doing research on automation platforms for my senior thesis. Could you share some case studies?
---
hey info@co.co`
  }
};

// ==========================================================================
// BATCH INPUT PARSER — Auto-detects JSON, CSV, or raw text blocks
// ==========================================================================
function parseBatchInput(rawInput) {
  const trimmed = rawInput.trim();
  if (!trimmed) return { format: 'empty', leads: [], error: 'Input is empty.' };

  // 1. Try JSON
  try {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      return { format: 'JSON Array', leads: parsed };
    } else if (typeof parsed === 'object' && parsed !== null) {
      if (Array.isArray(parsed.leads)) {
        return { format: 'JSON Object', leads: parsed.leads };
      }
      return { format: 'JSON Single', leads: [parsed] };
    }
  } catch (e) {
    // Not JSON — continue
  }

  // 2. Try CSV (header row with commas + at least one data row)
  const lines = trimmed.split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length >= 2) {
    const firstLine = lines[0];
    const commaCount = (firstLine.match(/,/g) || []).length;
    if (commaCount >= 2) {
      const rawHeaders = firstLine.split(',').map(h => h.trim());
      const headers = rawHeaders.map(h => {
        const lc = h.toLowerCase().replace(/[^a-z0-9]/g, '_').replace(/_+/g, '_');
        if (lc === 'name') return 'full_name';
        if (lc === 'company') return 'company_name';
        if (lc === 'budget') return 'budget_range';
        if (lc === 'title' || lc === 'job') return 'job_title';
        if (lc === 'size') return 'company_size';
        return lc;
      });
      const known = ['full_name', 'email', 'company_name', 'message', 'job_title', 'phone', 'budget_range', 'company_size'];
      const matchCount = headers.filter(h => known.includes(h)).length;
      if (matchCount >= 1) {
        const leads = [];
        for (let i = 1; i < lines.length; i++) {
          const values = lines[i].split(',').map(v => v.trim());
          const lead = {};
          headers.forEach((h, idx) => { lead[h] = values[idx] || ''; });
          leads.push(lead);
        }
        return { format: `CSV (${leads.length} rows)`, leads };
      }
    }
  }

  // 3. Raw text blocks separated by --- or triple newlines
  const blocks = trimmed.split(/\n\s*---\s*\n|\n{3,}/).map(b => b.trim()).filter(Boolean);
  if (blocks.length > 0) {
    return {
      format: `Raw Text (${blocks.length} blocks)`,
      leads: blocks.map(b => ({ raw_text: b }))
    };
  }

  return { format: 'unknown', leads: [], error: 'Could not parse the input.' };
}

// ==========================================================================
// MAIN COMPONENT
// ==========================================================================
export default function Home() {
  // --- STATE ---
  const [activeTab, setActiveTab] = useState('single');
  const [singleInputMode, setSingleInputMode] = useState('structured');
  const [isSettingsOpen, setIsSettingsOpen] = useState(true);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('lq-4f8a2e6c-9d1b-47f3-b5e0-8c3a71d29f56');

  // Connection Testing
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState(null);
  const [connectionError, setConnectionError] = useState('');

  // Single Lead Form
  const [singleLead, setSingleLead] = useState(TEST_CASES.hot.structured);
  const [plainTextLead, setPlainTextLead] = useState(PLAIN_TEXT_TESTS.rawEmail.text);

  // Batch
  const [batchJson, setBatchJson] = useState(BATCH_SAMPLES.json.value);
  const [detectedFormat, setDetectedFormat] = useState('JSON Array');

  // UI Loading/Error/Result
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [validationErrors, setValidationErrors] = useState([]);
  const [singleResult, setSingleResult] = useState(null);
  const [batchResult, setBatchResult] = useState(null);
  const [selectedBatchItem, setSelectedBatchItem] = useState(null);
  const [copiedOpener, setCopiedOpener] = useState(false);

  // Client-Side Batch Runner
  const [clientBatchItems, setClientBatchItems] = useState([]);
  const [clientBatchProgress, setClientBatchProgress] = useState({ total: 0, current: 0, completed: 0, failed: 0 });

  // Active test case highlight
  const [activeTestKey, setActiveTestKey] = useState('hot');

  // --- EFFECT: LOAD STORAGE ---
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const storedUrl = localStorage.getItem('n8n_webhook_url');
      const storedSecret = localStorage.getItem('n8n_webhook_secret');
      if (storedUrl) {
        setWebhookUrl(storedUrl);
        setIsSettingsOpen(false);
      }
      if (storedSecret) setWebhookSecret(storedSecret);
    }
  }, []);

  // --- EFFECT: Auto-detect batch format ---
  useEffect(() => {
    if (batchJson.trim()) {
      const { format } = parseBatchInput(batchJson);
      setDetectedFormat(format);
    } else {
      setDetectedFormat('');
    }
  }, [batchJson]);

  // --- ACTIONS ---
  const saveSettings = () => {
    localStorage.setItem('n8n_webhook_url', webhookUrl);
    localStorage.setItem('n8n_webhook_secret', webhookSecret);
    setIsSettingsOpen(false);
    setConnectionStatus(null);
  };

  const testWebhookConnection = async () => {
    if (!webhookUrl) { alert('Please enter a Webhook URL first.'); return; }
    setIsTestingConnection(true);
    setConnectionStatus(null);
    setConnectionError('');
    try {
      const response = await fetch('/api/lead', {
        method: 'GET',
        headers: { 'x-n8n-webhook-url': webhookUrl, 'x-n8n-webhook-secret': webhookSecret }
      });
      const data = await response.json();
      if (response.status === 200 && data.status === 'connected') {
        setConnectionStatus('success');
      } else {
        setConnectionStatus('failed');
        setConnectionError(data.error || data.message || `HTTP ${response.status}`);
      }
    } catch (err) {
      setConnectionStatus('failed');
      setConnectionError(err.message || 'Network error.');
    } finally {
      setIsTestingConnection(false);
    }
  };

  const handleSingleInputChange = (e) => {
    const { name, value } = e.target;
    setSingleLead(prev => ({ ...prev, [name]: value }));
    setActiveTestKey(null);
  };

  const loadTestCase = (key) => {
    const tc = TEST_CASES[key];
    if (tc) {
      setSingleLead({ ...tc.structured });
      setSingleInputMode('structured');
      setActiveTestKey(key);
    }
  };

  const loadPlainTextTest = (key) => {
    const tc = PLAIN_TEXT_TESTS[key];
    if (tc) {
      setPlainTextLead(tc.text);
      setSingleInputMode('plain');
    }
  };

  const loadBatchSample = (key) => {
    const sample = BATCH_SAMPLES[key];
    if (sample) setBatchJson(sample.value);
  };

  const submitSingleLead = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    setValidationErrors([]);
    setSingleResult(null);
    setBatchResult(null);
    setSelectedBatchItem(null);
    setClientBatchItems([]);

    const payload = singleInputMode === 'structured'
      ? singleLead
      : { raw_text: plainTextLead };

    try {
      const response = await fetch('/api/lead', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-n8n-webhook-url': webhookUrl,
          'x-n8n-webhook-secret': webhookSecret,
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok) {
        if (response.status === 400 && data.errors) {
          setValidationErrors(data.errors);
          setError('Validation Failed');
          return;
        }
        const errMsg = data.error || data.message || `Server responded with status ${response.status}`;
        const errDetails = data.details ? ` (${data.details})` : '';
        throw new Error(`${errMsg}${errDetails}`);
      }

      // n8n wraps webhook responses in a single-element array — unwrap it
      const parsedData = Array.isArray(data) ? data[0] : data;
      setSingleResult(parsedData);
    } catch (err) {
      console.error(err);
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const submitBatchLeads = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    setValidationErrors([]);
    setSingleResult(null);
    setBatchResult(null);
    setSelectedBatchItem(null);

    try {
      // Parse the batch input (auto-detect JSON, CSV, or raw text)
      const { leads, error: parseError } = parseBatchInput(batchJson);

      if (parseError || leads.length === 0) {
        throw new Error(parseError || 'Could not parse any leads from the input. Try JSON array, CSV, or text blocks separated by ---');
      }

      // Client-side batch runner: process leads one at a time
      const items = leads.map((lead, i) => ({
        lead,
        name: lead.full_name || lead.raw_text?.substring(0, 30) || `Lead ${i + 1}`,
        status: 'pending',
        result: null,
        error: null
      }));

      setClientBatchItems([...items]);
      setClientBatchProgress({ total: leads.length, current: 0, completed: 0, failed: 0 });

      for (let i = 0; i < leads.length; i++) {
        items[i].status = 'processing';
        setClientBatchItems([...items]);
        setClientBatchProgress(prev => ({ ...prev, current: i + 1 }));

        try {
          const response = await fetch('/api/lead', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-n8n-webhook-url': webhookUrl,
              'x-n8n-webhook-secret': webhookSecret,
            },
            body: JSON.stringify(leads[i]),
          });

          const data = await response.json();
          const parsed = Array.isArray(data) ? data[0] : data;

          if (!response.ok) {
            items[i].status = 'error';
            items[i].error = parsed.errors?.join(', ') || parsed.error || `HTTP ${response.status}`;
            items[i].result = { ...parsed, status: 'error', full_name: leads[i].full_name || 'Unknown', email: leads[i].email || '' };
            setClientBatchProgress(prev => ({ ...prev, failed: prev.failed + 1 }));
          } else {
            items[i].status = 'success';
            items[i].result = parsed;
            items[i].name = parsed.full_name || items[i].name;
            setClientBatchProgress(prev => ({ ...prev, completed: prev.completed + 1 }));
          }
        } catch (err) {
          items[i].status = 'error';
          items[i].error = err.message;
          items[i].result = { status: 'error', full_name: leads[i].full_name || 'Unknown', email: leads[i].email || '', errors: [err.message] };
          setClientBatchProgress(prev => ({ ...prev, failed: prev.failed + 1 }));
        }

        setClientBatchItems([...items]);
      }

      // Compile final summary
      const successItems = items.filter(i => i.status === 'success');
      const failedItems = items.filter(i => i.status === 'error');
      const tiers = { Hot: 0, Warm: 0, Cold: 0 };
      successItems.forEach(i => {
        const tier = i.result?.priority_tier;
        if (tier && tier in tiers) tiers[tier]++;
      });

      setBatchResult({
        status: 'success',
        message: 'Batch processing complete',
        summary: {
          total_processed: items.length,
          successful: successItems.length,
          failed: failedItems.length,
          tiers
        },
        results: items.map((item, idx) => ({
          ...(item.result || {}),
          _batch_index: idx,
          status: item.status === 'success' ? 'success' : 'error',
          errors: item.error ? [item.error] : item.result?.errors
        }))
      });

      setClientBatchItems([]);

    } catch (err) {
      console.error(err);
      setError(err.message);
      setClientBatchItems([]);
    } finally {
      setIsLoading(false);
    }
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    setCopiedOpener(true);
    setTimeout(() => setCopiedOpener(false), 2000);
  };

  const formatBatchJson = () => {
    try {
      const parsed = JSON.parse(batchJson);
      setBatchJson(JSON.stringify(parsed, null, 2));
    } catch (e) {
      // Not JSON — that is OK
    }
  };

  // --- RENDER HELPERS ---
  const getTierBadgeClass = (tier) => {
    if (tier === 'Hot') return 'badge hot';
    if (tier === 'Warm') return 'badge warm';
    return 'badge cold';
  };

  const getScoreCircleClass = (tier) => {
    if (tier === 'Hot') return 'score-circle hot';
    if (tier === 'Warm') return 'score-circle warm';
    return 'score-circle cold';
  };

  // Progress percentage for batch runner
  const batchPercent = clientBatchProgress.total > 0
    ? Math.round((clientBatchProgress.current / clientBatchProgress.total) * 100)
    : 0;

  return (
    <div className="app-container">
      {/* HEADER */}
      <header className="header">
        <h1>Lead Qualification Hub</h1>
        <p>Inbound Lead Scoring, Vector Memory Lookup & Automated Response Pipeline</p>
      </header>

      {/* SETTINGS COLLAPSIBLE CARD */}
      <div className="card settings-card">
        <div
          className={`settings-toggle ${isSettingsOpen ? 'open' : ''}`}
          onClick={() => setIsSettingsOpen(!isSettingsOpen)}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span>🔗 n8n Connection Settings</span>
            {connectionStatus === 'success' && (
              <span className="badge" style={{ color: 'var(--success)', backgroundColor: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.2)', textTransform: 'none' }}>
                🟢 Connected
              </span>
            )}
            {connectionStatus === 'failed' && (
              <span className="badge" style={{ color: 'var(--error)', backgroundColor: 'var(--error-bg)', border: '1px solid rgba(244,63,94,0.2)', textTransform: 'none' }}>
                🔴 Connection Failed
              </span>
            )}
          </div>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="6 9 12 15 18 9"></polyline>
          </svg>
        </div>
        <div className={`settings-content ${isSettingsOpen ? 'open' : ''}`}>
          <div className="form-group">
            <label htmlFor="webhookUrl">n8n Production Webhook URL</label>
            <input type="text" id="webhookUrl" placeholder="https://your-n8n-instance.com/webhook/lead" value={webhookUrl} onChange={(e) => setWebhookUrl(e.target.value)} />
            <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>
              Note: Copy the <strong>Production URL</strong> from your n8n Webhook node.
            </p>
          </div>
          <div className="form-group">
            <label htmlFor="webhookSecret">Webhook Secret (x-lead-webhook-secret)</label>
            <input type="password" id="webhookSecret" placeholder="Webhook secret token" value={webhookSecret} onChange={(e) => setWebhookSecret(e.target.value)} />
          </div>
          {connectionStatus === 'failed' && (
            <div className="error-message" style={{ fontSize: '0.8rem', padding: '10px 12px', marginBottom: '16px' }}>
              <strong>Verification Error:</strong> {connectionError}
            </div>
          )}
          <div style={{ display: 'flex', gap: '12px' }}>
            <button className="btn" style={{ maxWidth: '200px', padding: '10px 14px' }} onClick={saveSettings}>
              Save Settings
            </button>
            <button
              type="button"
              className="btn"
              style={{ maxWidth: '200px', padding: '10px 14px', background: 'none', border: '1px solid var(--border-color)', color: 'var(--text-secondary)', boxShadow: 'none' }}
              onClick={testWebhookConnection}
              disabled={isTestingConnection || !webhookUrl}
            >
              {isTestingConnection ? 'Testing...' : 'Test Connection'}
            </button>
          </div>
        </div>
      </div>

      {/* DASHBOARD BODY */}
      <div className="dashboard-grid">

        {/* LEFT COLUMN: INPUT */}
        <div className="card">
          <div className="tabs">
            <button
              className={`tab-btn ${activeTab === 'single' ? 'active' : ''}`}
              onClick={() => setActiveTab('single')}
            >
              Single Lead
            </button>
            <button
              className={`tab-btn ${activeTab === 'batch' ? 'active' : ''}`}
              onClick={() => setActiveTab('batch')}
            >
              Batch Processing
            </button>
          </div>

          {/* TAB 1: SINGLE LEAD */}
          {activeTab === 'single' && (
            <div>
              {/* INPUT MODE SWITCHER */}
              <div style={{ display: 'flex', gap: '10px', marginBottom: '16px', background: 'rgba(15,23,42,0.4)', padding: '4px', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                <button type="button" onClick={() => setSingleInputMode('structured')}
                  style={{ flex: 1, background: singleInputMode === 'structured' ? 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)' : 'none', border: 'none', borderRadius: '6px', color: '#fff', padding: '8px', fontWeight: 600, cursor: 'pointer', fontSize: '0.85rem', transition: 'all 0.2s' }}>
                  Structured Form
                </button>
                <button type="button" onClick={() => setSingleInputMode('plain')}
                  style={{ flex: 1, background: singleInputMode === 'plain' ? 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)' : 'none', border: 'none', borderRadius: '6px', color: '#fff', padding: '8px', fontWeight: 600, cursor: 'pointer', fontSize: '0.85rem', transition: 'all 0.2s' }}>
                  Plain Text (AI Extract)
                </button>
              </div>

              {/* MODE A: STRUCTURED FORM */}
              {singleInputMode === 'structured' && (
                <>
                  {/* TEST CASE BUTTONS */}
                  <div className="test-case-bar">
                    <span className="test-case-bar-label">Load Test:</span>
                    {Object.entries(TEST_CASES).map(([key, tc]) => (
                      <button
                        key={key}
                        type="button"
                        className={`test-case-btn ${activeTestKey === key ? 'active' : ''}`}
                        onClick={() => loadTestCase(key)}
                        title={tc.description}
                      >
                        {tc.label}
                      </button>
                    ))}
                  </div>

                  <form onSubmit={submitSingleLead}>
                    <div className="form-row">
                      <div className="form-group">
                        <label htmlFor="full_name">Full Name *</label>
                        <input type="text" id="full_name" name="full_name" required value={singleLead.full_name} onChange={handleSingleInputChange} />
                      </div>
                      <div className="form-group">
                        <label htmlFor="email">Email *</label>
                        <input type="email" id="email" name="email" required value={singleLead.email} onChange={handleSingleInputChange} />
                      </div>
                    </div>
                    <div className="form-row">
                      <div className="form-group">
                        <label htmlFor="company_name">Company Name</label>
                        <input type="text" id="company_name" name="company_name" value={singleLead.company_name} onChange={handleSingleInputChange} />
                      </div>
                      <div className="form-group">
                        <label htmlFor="job_title">Job Title</label>
                        <input type="text" id="job_title" name="job_title" value={singleLead.job_title} onChange={handleSingleInputChange} />
                      </div>
                    </div>
                    <div className="form-row">
                      <div className="form-group">
                        <label htmlFor="company_size">Company Size</label>
                        <select id="company_size" name="company_size" value={singleLead.company_size} onChange={handleSingleInputChange}>
                          <option value="">Select Size...</option>
                          <option value="1-10">1-10 employees</option>
                          <option value="11-50">11-50 employees</option>
                          <option value="51-200">51-200 employees</option>
                          <option value="201-500">201-500 employees</option>
                          <option value="500+">500+ employees</option>
                        </select>
                      </div>
                      <div className="form-group">
                        <label htmlFor="budget_range">Monthly Budget Range</label>
                        <select id="budget_range" name="budget_range" value={singleLead.budget_range} onChange={handleSingleInputChange}>
                          <option value="">Select Budget...</option>
                          <option value="Unknown">Unknown / Not Disclosed</option>
                          <option value="Under $1k/mo">Under $1k/mo</option>
                          <option value="$1k-$5k/mo">$1k-$5k/mo</option>
                          <option value="$5k-$15k/mo">$5k-$15k/mo</option>
                          <option value="$15k+/mo">$15k+/mo</option>
                        </select>
                      </div>
                    </div>
                    <div className="form-group">
                      <label htmlFor="phone">Phone Number</label>
                      <input type="tel" id="phone" name="phone" value={singleLead.phone} onChange={handleSingleInputChange} />
                    </div>
                    <div className="form-group">
                      <label htmlFor="message">Inquiry Message *</label>
                      <textarea id="message" name="message" required value={singleLead.message} onChange={handleSingleInputChange}></textarea>
                      <p style={{ fontSize: '0.7rem', color: singleLead.message.length < 10 ? '#f59e0b' : 'var(--text-muted)', marginTop: '4px', fontWeight: singleLead.message.length < 10 ? 700 : 400 }}>
                        {singleLead.message.length < 10
                          ? `⚪ Low-Context (${singleLead.message.length}/10 chars) — will skip AI, instant Cold score`
                          : `${singleLead.message.length} characters`}
                      </p>
                    </div>
                    <button type="submit" className="btn" disabled={isLoading || !webhookUrl}>
                      {isLoading ? 'Qualifying Lead...' : 'Submit Lead Form'}
                    </button>
                  </form>
                </>
              )}

              {/* MODE B: PLAIN RAW TEXT */}
              {singleInputMode === 'plain' && (
                <>
                  {/* PLAIN TEXT TEST CASE BUTTONS */}
                  <div className="test-case-bar">
                    <span className="test-case-bar-label">Load Test:</span>
                    {Object.entries(PLAIN_TEXT_TESTS).map(([key, tc]) => (
                      <button
                        key={key}
                        type="button"
                        className="test-case-btn"
                        onClick={() => loadPlainTextTest(key)}
                        title={tc.description}
                      >
                        {tc.label}
                      </button>
                    ))}
                  </div>

                  <form onSubmit={submitSingleLead}>
                    <div className="form-group">
                      <label htmlFor="plainTextLead">Paste Raw Lead Message / Email *</label>
                      <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                        Paste any unstructured text (e.g. an email, chat transcript, or contact note). The system will automatically extract the lead details and score them.
                      </p>
                      <textarea
                        id="plainTextLead"
                        required
                        style={{ minHeight: '320px' }}
                        value={plainTextLead}
                        onChange={(e) => setPlainTextLead(e.target.value)}
                      ></textarea>
                    </div>
                    <button type="submit" className="btn" disabled={isLoading || !webhookUrl}>
                      {isLoading ? 'Extracting & Scoring...' : 'Extract & Qualify Lead'}
                    </button>
                  </form>
                </>
              )}
            </div>
          )}

          {/* TAB 2: BATCH PROCESSING */}
          {activeTab === 'batch' && (
            <div>
              {/* BATCH SAMPLE BUTTONS */}
              <div className="test-case-bar">
                <span className="test-case-bar-label">Load Sample:</span>
                {Object.entries(BATCH_SAMPLES).map(([key, sample]) => (
                  <button
                    key={key}
                    type="button"
                    className="test-case-btn"
                    onClick={() => loadBatchSample(key)}
                    title={sample.description}
                  >
                    {sample.label}
                  </button>
                ))}
              </div>

              <form onSubmit={submitBatchLeads}>
                <div className="form-group">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <label htmlFor="batchJson" style={{ marginBottom: 0 }}>Batch Input (Any Format)</label>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      {detectedFormat && detectedFormat !== 'empty' && detectedFormat !== 'unknown' && (
                        <span className="format-badge">✓ {detectedFormat}</span>
                      )}
                      <button type="button" className="copy-btn" style={{ position: 'static' }} onClick={formatBatchJson}>
                        Format JSON
                      </button>
                    </div>
                  </div>
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                    Accepts <strong>JSON array</strong>, <strong>CSV</strong> (with header row), or <strong>raw text blocks</strong> separated by <code>---</code>. Each lead is processed individually with real-time progress.
                  </p>
                  <textarea
                    id="batchJson"
                    style={{ minHeight: '300px', fontFamily: 'monospace', fontSize: '0.85rem' }}
                    value={batchJson}
                    onChange={(e) => setBatchJson(e.target.value)}
                  ></textarea>
                </div>

                <button type="submit" className="btn" disabled={isLoading || !webhookUrl}>
                  {isLoading ? `Processing... (${clientBatchProgress.current}/${clientBatchProgress.total})` : 'Process Batch'}
                </button>
              </form>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: RESULTS */}
        <div className="card" style={{ minHeight: '480px' }}>
          <h2 className="card-title">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
              <polyline points="14 2 14 8 20 8"></polyline>
              <line x1="16" y1="13" x2="8" y2="13"></line>
              <line x1="16" y1="17" x2="8" y2="17"></line>
              <polyline points="10 9 9 9 8 9"></polyline>
            </svg>
            Live Pipeline Results
          </h2>

          {/* CLIENT-SIDE BATCH PROGRESS (shown during processing) */}
          {isLoading && clientBatchItems.length > 0 && (
            <div className="results-display">
              <div className="progress-container">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <span style={{ fontWeight: 700, color: '#fff', fontSize: '1rem' }}>Batch Processing</span>
                  <span style={{ fontWeight: 700, color: 'var(--accent-primary)', fontSize: '1rem' }}>{batchPercent}%</span>
                </div>
                <div className="progress-bar-track">
                  <div className="progress-bar-fill" style={{ width: `${batchPercent}%` }}></div>
                </div>
                <div className="progress-stats">
                  <span>Lead {clientBatchProgress.current} of {clientBatchProgress.total}</span>
                  <span>
                    <span style={{ color: 'var(--success)' }}>{clientBatchProgress.completed} done</span>
                    {clientBatchProgress.failed > 0 && <span style={{ color: 'var(--error)', marginLeft: '8px' }}>{clientBatchProgress.failed} failed</span>}
                  </span>
                </div>
              </div>

              {/* Live Items List */}
              <div className="batch-results-list" style={{ maxHeight: '500px' }}>
                {clientBatchItems.map((item, index) => (
                  <div
                    key={index}
                    className="batch-item-card"
                    style={item.status === 'processing' ? { borderColor: 'var(--accent-primary)', backgroundColor: 'rgba(59, 130, 246, 0.05)' } : {}}
                    onClick={() => item.result && setSelectedBatchItem(item.result)}
                  >
                    <div className="batch-item-info">
                      <h4>{item.name}</h4>
                      <p style={{ fontSize: '0.75rem' }}>
                        {item.status === 'processing' && 'Analyzing with Groq & Pinecone...'}
                        {item.status === 'success' && `${item.result?.priority_tier || 'Scored'} — Score: ${item.result?.lead_score ?? '?'}/100`}
                        {item.status === 'error' && (item.error || 'Failed')}
                        {item.status === 'pending' && 'Waiting...'}
                      </p>
                    </div>
                    <span className={`batch-item-status ${item.status}`}>
                      {item.status === 'processing' && '⏳ Running'}
                      {item.status === 'success' && '✓ Done'}
                      {item.status === 'error' && '✗ Failed'}
                      {item.status === 'pending' && '○ Pending'}
                    </span>
                  </div>
                ))}
              </div>

              {/* Inspect a completed item while batch is still running */}
              {selectedBatchItem && (
                <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '16px', marginTop: '12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h4 style={{ color: '#fff', fontWeight: 700 }}>{selectedBatchItem.full_name}</h4>
                    {selectedBatchItem.lead_score !== undefined && (
                      <div className={getScoreCircleClass(selectedBatchItem.priority_tier)} style={{ width: '50px', height: '50px' }}>
                        <span className="score-value" style={{ fontSize: '1rem' }}>{selectedBatchItem.lead_score}</span>
                      </div>
                    )}
                  </div>
                  {selectedBatchItem.intent_summary && <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '6px' }}>{selectedBatchItem.intent_summary}</p>}
                </div>
              )}

              <style jsx global>{`
                @keyframes spin { to { transform: rotate(360deg); } }
              `}</style>
            </div>
          )}

          {/* GENERIC SINGLE-LEAD SPINNER */}
          {isLoading && clientBatchItems.length === 0 && (
            <div className="results-placeholder" style={{ border: 'none' }}>
              <div style={{ width: '50px', height: '50px', border: '4px solid rgba(59, 130, 246, 0.1)', borderTopColor: 'var(--accent-primary)', borderRadius: '50%', animation: 'spin 1s linear infinite', marginBottom: '20px' }}></div>
              <p style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Analyzing and Triage in Progress...</p>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: '4px' }}>
                {singleInputMode === 'plain' && activeTab === 'single'
                  ? 'Extracting structured details & scoring lead via Groq...'
                  : 'Normalizing fields, searching memory, and scoring via Groq...'}
              </p>
              <style jsx global>{`
                @keyframes spin { to { transform: rotate(360deg); } }
              `}</style>
            </div>
          )}

          {/* ERROR STATE */}
          {error && (
            <div className="error-message">
              <strong>{error === 'Validation Failed' ? 'Lead Validation Failed' : 'Pipeline Connection Error'}:</strong>
              <p style={{ marginTop: '4px' }}>
                {error === 'Validation Failed'
                  ? 'The n8n workflow rejected the submission due to the following validation errors:'
                  : error}
              </p>
              {error === 'Validation Failed' && validationErrors.length > 0 && (
                <ul style={{ marginTop: '8px', paddingLeft: '20px', fontSize: '0.85rem', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  {validationErrors.map((err, idx) => (
                    <li key={idx} style={{ color: '#fda4af' }}>⚠️ {err}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* PLACEHOLDER STATE */}
          {!isLoading && !error && !singleResult && !batchResult && (
            <div className="results-placeholder">
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="12" y1="16" x2="12" y2="12"></line>
                <line x1="12" y1="8" x2="12.01" y2="8"></line>
              </svg>
              <p style={{ fontWeight: 600 }}>No results to display yet</p>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                Submit a lead form on the left or run a batch. Use the test case buttons to quickly load demo data for each pipeline path.
              </p>
            </div>
          )}

          {/* SINGLE LEAD RESULT VIEW */}
          {singleResult && (
            <div className="results-display">
              <div className="result-header">
                <div className="lead-meta">
                  <h3>{singleResult.full_name}</h3>
                  <p>{singleResult.job_title ? `${singleResult.job_title} @ ` : ''}{singleResult.company_name || 'Individual'}</p>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '2px' }}>{singleResult.email}</p>
                </div>
                <div className={getScoreCircleClass(singleResult.priority_tier)}>
                  <span className="score-value">{singleResult.lead_score}</span>
                  <span className="score-label">score</span>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                <span className={getTierBadgeClass(singleResult.priority_tier)}>
                  {singleResult.priority_tier === 'Hot' ? '🔥 ' : singleResult.priority_tier === 'Warm' ? '🟡 ' : '🔵 '}
                  {singleResult.priority_tier} Priority
                </span>
                {singleResult.raw_text && (
                  <span className="badge" style={{ color: 'var(--accent-primary)', backgroundColor: 'var(--accent-primary-glow)', border: '1px solid rgba(59,130,246,0.2)' }}>
                    ✨ AI Extracted
                  </span>
                )}
                {singleResult._fallback && (
                  <span className="badge" style={{ color: 'var(--text-muted)', backgroundColor: 'rgba(255,255,255,0.05)', border: '1px solid var(--border-color)' }}>
                    Fallback Scoring
                  </span>
                )}
                {singleResult.lead_score === 0 && singleResult.priority_tier === 'Cold' && singleResult._fallback && (
                  <span className="badge" style={{ color: '#f59e0b', backgroundColor: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.2)' }}>
                    ⚪ Low-Context
                  </span>
                )}
              </div>

              {/* PINECONE HISTORY ALERTS */}
              {singleResult._history_found && (
                <div className="history-banner">
                  <div className="history-banner-icon">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"></path>
                    </svg>
                  </div>
                  <div className="history-banner-text">
                    <h4>Vector Match Found ({((singleResult._history_details?.score || 0) * 100).toFixed(0)}% Similarity)</h4>
                    <p>
                      Returning Lead detected. Previously submitted on <strong>{new Date(singleResult._history_details?.created_at).toLocaleDateString()}</strong>.
                    </p>
                    <p style={{ fontStyle: 'italic', fontSize: '0.8rem', marginTop: '4px', borderLeft: '2px solid rgba(59,130,246,0.3)', paddingLeft: '6px' }}>
                      Previous Message: &quot;{singleResult._history_details?.message}&quot;
                    </p>
                  </div>
                </div>
              )}

              {/* METADATA CARD (always show) */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', background: 'rgba(15,23,42,0.2)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border-color)', fontSize: '0.8rem' }}>
                <div><strong>Company Size:</strong> {singleResult.company_size || 'Unknown'}</div>
                <div><strong>Est. Budget:</strong> {singleResult.budget_range || 'Unknown'}</div>
                {singleResult.phone && <div style={{ gridColumn: 'span 2' }}><strong>Phone:</strong> {singleResult.phone}</div>}
              </div>

              {/* DETAILS SECTIONS */}
              <div className={`detail-section ${singleResult.priority_tier?.toLowerCase()}`}>
                <div className="detail-title">Core Intent Summary</div>
                <div className="detail-content">{singleResult.intent_summary}</div>
              </div>

              <div className="opener-container">
                <div className="detail-title">Suggested Email Opener</div>
                <div className="detail-content" style={{ paddingRight: '40px', fontStyle: 'italic', color: '#e2e8f0' }}>
                  &quot;{singleResult.suggested_opener}&quot;
                </div>
                <button className="copy-btn" onClick={() => copyToClipboard(singleResult.suggested_opener)}>
                  {copiedOpener ? 'Copied!' : 'Copy'}
                </button>
              </div>

              {/* ORIGINAL MESSAGE */}
              {singleResult.message && (
                <details style={{ background: 'rgba(15,23,42,0.2)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '12px', fontSize: '0.85rem' }}>
                  <summary style={{ cursor: 'pointer', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Original Message</summary>
                  <p style={{ color: 'var(--text-primary)', marginTop: '8px', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{singleResult.message}</p>
                </details>
              )}

              <div>
                <div className="detail-title">Red Flags Checked</div>
                {singleResult.red_flags && singleResult.red_flags.length > 0 && singleResult.red_flags[0] !== 'None' ? (
                  <div className="flag-list">
                    {typeof singleResult.red_flags === 'string' ? (
                      singleResult.red_flags.split(';').map((flag, i) => (
                        <span key={i} className="flag-pill">⚠️ {flag.trim()}</span>
                      ))
                    ) : (
                      singleResult.red_flags.map((flag, i) => (
                        <span key={i} className="flag-pill">⚠️ {flag}</span>
                      ))
                    )}
                  </div>
                ) : (
                  <p style={{ fontSize: '0.9rem', color: 'var(--success)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                    Clean Record — No Red Flags Detected
                  </p>
                )}
              </div>
            </div>
          )}

          {/* BATCH LEADS RESULT VIEW */}
          {batchResult && (
            <div className="results-display">
              <div className="result-header">
                <div className="lead-meta">
                  <h3>Batch Processing Complete</h3>
                  <p>Processed {batchResult.summary?.total_processed} leads individually</p>
                </div>
                <div className="score-circle" style={{ borderColor: 'var(--success)' }}>
                  <span className="score-value">{batchResult.summary?.successful}</span>
                  <span className="score-label">Passed</span>
                </div>
              </div>

              {/* BATCH STATISTICS GRID */}
              <div className="batch-stats-grid">
                <div className="stat-box">
                  <div className="stat-value">{batchResult.summary?.total_processed}</div>
                  <div className="stat-label">Total</div>
                </div>
                <div className="stat-box hot">
                  <div className="stat-value" style={{ color: 'var(--tier-hot)' }}>{batchResult.summary?.tiers?.Hot}</div>
                  <div className="stat-label">Hot</div>
                </div>
                <div className="stat-box warm">
                  <div className="stat-value" style={{ color: 'var(--tier-warm)' }}>{batchResult.summary?.tiers?.Warm}</div>
                  <div className="stat-label">Warm</div>
                </div>
                <div className="stat-box cold">
                  <div className="stat-value" style={{ color: 'var(--tier-cold)' }}>{batchResult.summary?.tiers?.Cold}</div>
                  <div className="stat-label">Cold</div>
                </div>
              </div>

              {/* BATCH ITEMS LIST */}
              <div className="detail-title" style={{ marginBottom: '8px' }}>Processed Records (Click to inspect)</div>
              <div className="batch-results-list">
                {batchResult.results?.map((item, index) => (
                  <div
                    key={index}
                    className="batch-item-card"
                    style={selectedBatchItem?._batch_index === item._batch_index ? { borderColor: 'var(--accent-primary)', backgroundColor: 'rgba(59, 130, 246, 0.05)' } : {}}
                    onClick={() => setSelectedBatchItem(item)}
                  >
                    <div className="batch-item-info">
                      <h4>{item.full_name || 'Invalid Lead'}</h4>
                      <p>{item.company_name || 'No Company'} • {item.email || 'No Email'}</p>
                    </div>
                    <div>
                      {item.status === 'error' ? (
                        <span className="badge" style={{ color: 'var(--error)', backgroundColor: 'var(--error-bg)', border: '1px solid rgba(244,63,94,0.2)' }}>
                          Rejected
                        </span>
                      ) : (
                        <span className={getTierBadgeClass(item.priority_tier)}>
                          {item.priority_tier === 'Hot' ? '🔥 ' : item.priority_tier === 'Warm' ? '🟡 ' : '🔵 '}
                          Score: {item.lead_score}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* DETAILED SELECTED BATCH ITEM BLOCK */}
              {selectedBatchItem && (
                <div className="results-display" style={{ borderTop: '1px solid var(--border-color)', paddingTop: '20px', marginTop: '12px', animation: 'fadeIn 0.3s ease-out' }}>
                  <div className="result-header" style={{ border: 'none', padding: 0 }}>
                    <div className="lead-meta">
                      <h4 style={{ fontSize: '1.2rem', color: '#fff', fontWeight: 700 }}>{selectedBatchItem.full_name}</h4>
                      <p style={{ fontSize: '0.85rem' }}>{selectedBatchItem.job_title} @ {selectedBatchItem.company_name}</p>
                    </div>
                    {selectedBatchItem.status !== 'error' && (
                      <div className={getScoreCircleClass(selectedBatchItem.priority_tier)} style={{ width: '60px', height: '60px' }}>
                        <span className="score-value" style={{ fontSize: '1.2rem' }}>{selectedBatchItem.lead_score}</span>
                      </div>
                    )}
                  </div>

                  {selectedBatchItem.status === 'error' ? (
                    <div className="error-message" style={{ marginBottom: 0 }}>
                      <strong>Validation Rejected:</strong>
                      <p style={{ fontSize: '0.85rem', marginTop: '2px' }}>{selectedBatchItem.errors?.join(', ')}</p>
                    </div>
                  ) : (
                    <>
                      {selectedBatchItem._history_found && (
                        <div className="history-banner" style={{ padding: '12px' }}>
                          <div className="history-banner-icon" style={{ marginTop: '0px' }}>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"></path>
                            </svg>
                          </div>
                          <div className="history-banner-text">
                            <h5 style={{ fontWeight: 700, color: '#fff', fontSize: '0.85rem' }}>Pinecone Memory Match ({((selectedBatchItem._history_details?.score || 0) * 100).toFixed(0)}%)</h5>
                            <p style={{ fontSize: '0.75rem' }}>Returning lead. Previous inquiry: &quot;{selectedBatchItem._history_details?.message}&quot;</p>
                          </div>
                        </div>
                      )}

                      <div className={`detail-section ${selectedBatchItem.priority_tier?.toLowerCase()}`} style={{ padding: '12px' }}>
                        <div className="detail-title" style={{ fontSize: '0.7rem' }}>Intent Summary</div>
                        <div className="detail-content" style={{ fontSize: '0.9rem' }}>{selectedBatchItem.intent_summary}</div>
                      </div>

                      <div className="opener-container" style={{ padding: '14px' }}>
                        <div className="detail-title" style={{ fontSize: '0.7rem' }}>Opener Outreach</div>
                        <div className="detail-content" style={{ fontSize: '0.9rem', fontStyle: 'italic', paddingRight: '40px' }}>
                          &quot;{selectedBatchItem.suggested_opener}&quot;
                        </div>
                        <button className="copy-btn" style={{ top: '8px', right: '8px' }} onClick={() => copyToClipboard(selectedBatchItem.suggested_opener)}>
                          {copiedOpener ? 'Copied!' : 'Copy'}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
