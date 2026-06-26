# AI Automation Engineer Technical Assessment
## Inbound Lead Qualification, Vector Memory & Next.js Dashboard

**Candidate Track:** Intern & Full-Time Candidate Track  
**Role:** AI Automation Engineer  
**Project:** End-to-End Automated Lead Triage, Scoring, and Routing System

---

## 1. Executive Summary & Architecture Overview

This project is a production-ready B2B Inbound Lead Qualification and Response Automation system. It solves the operational bottleneck of manual inbox triage by building a high-throughput, resilient, and intelligent lead-processing pipeline. 

The system is built on a two-tier architecture:
1. **Backend Engine (n8n & External APIs):** A robust n8n workflow acting as the event-driven middleware. It handles secure webhook ingestion, validation/normalization, Pinecone vector similarity search (for historical lead memory), Groq-powered LLM analysis, Airtable database synchronization, and multi-channel Slack routing.
2. **Frontend Dashboard (Next.js & Vanilla CSS):** A premium dark-theme interface that provides real-time interaction. Users can submit structured leads, paste unstructured raw messages (which the AI automatically parses), or run complex batch uploads (JSON/CSV/Text). It includes a secure API proxy to prevent credential leaks and a built-in connection diagnostic tester.

### High-Level Data Flow Diagram

```
                       [ Next.js Webapp ]
               (Structured Form / Plain Text / Batch)
                                │
             POST /api/lead     ▼ (Secure Serverless Proxy)
               [ n8n Webhook /lead (GET & POST) ]
                                │
                                ▼
                     [ Secure Auth Check ] ──▶ (Invalid Secret) ──▶ Respond 401
                                │ (Valid Secret)
                                ▼
                            Is Ping?
                             ├── Yes ──▶ Respond 200 ("connected")
                             └── No
                                  │
                                  ▼
                  [ Detect & Parse Payload ] (Supports single, CSV, JSON, or Raw Text)
                                │
                                ▼
                   [ Loop Over Leads (1-by-1) ]
                                │
        ┌──────────────────────┴──────────────────────┐
        ▼                                             ▼
  [ Loop Item ]                                [ Loop Done ]
        │                                             │
        ▼                                             ▼
[ Validate & Trim ]                            [ Route Response ]
  is_valid?                                     Single vs Batch
    ├── No ──▶ Slack Error & Record                   │
    └── Yes                                           ├─▶ Single: 200/400 JSON
         │                                            └─▶ Batch:  Slack Summary &
         ▼                                                        200 Batch JSON
   Message ≥ 10 chars?
    ├── No  ──▶ Cold Default ──▶ Airtable + Slack ──▶ Record
    └── Yes
         │
         ▼
   [ Pinecone: Get Embedding ] (Inference API /embed)
         │
         ▼
   [ Pinecone: Query Similar ] (Index /query)
         │
         ▼
   [ Prepare AI Request ] (Injects duplicate context & extraction rules if raw_text)
         │
         ▼
   [ Groq: Score Lead ] (Sub-second LLM extraction & classification)
         │
         ▼
   [ Parse & Fallback ] (Merges extracted fields & validates schema)
         │
         ▼
   [ Route by Tier ] (Hot/Warm/Cold Slack channel selection)
         │
         ▼
   [ Airtable: Append Row ] & [ Slack: Notify Team ]
         │
         ▼
   [ Pinecone: Upsert Vector ] (Index /vectors/upsert for future memory)
         │
         ▼
   [ Record Result ]
```

---

## 2. Key Design Decisions

Every technical decision in this architecture was made to optimize **efficiency, security, and extreme resilience** under production-grade loads.

### 🛡️ Secure API Proxying & CORS Bypass
* **Problem:** Direct frontend-to-n8n calls expose the shared webhook secret to the browser's network inspect tab and trigger CORS (Cross-Origin Resource Sharing) restrictions.
* **Decision:** Implemented a serverless Next.js API route (`/api/lead`) that acts as a proxy. It retrieves the secret and webhook URL from environment variables, appends the authorization headers server-side, and calls n8n.
* **Benefit:** Absolute protection of API secrets and 100% compliant CORS-free requests.

### ⚡ Sub-Second AI Inference with Groq (Llama-3.3-70b-versatile)
* **Problem:** Lead qualification must happen fast enough to support a real-time synchronous web interface without causing timeout errors.
* **Decision:** Selected `llama-3.3-70b-versatile` hosted on Groq. The model is run with a low temperature (`0.2`) to ensure deterministic scoring.
* **Benefit:** Delivers sub-second, state-of-the-art reasoning and structured JSON output at near-zero cost, ensuring a highly responsive frontend.

### 🛑 Pre-AI Filtering & Token Efficiency
* **Problem:** Invalid inputs (missing emails, empty forms) or extremely short messages (e.g., "hi", "hey") consume unnecessary and expensive LLM tokens.
* **Decision:** Implemented a robust Javascript normalization layer before the AI node.
  * Leads missing required fields are caught immediately, bypassing the AI entirely and writing to a dedicated `#lead-errors` channel.
  * Leads with messages shorter than 10 characters are automatically categorized as **Low-Context (Cold)**, bypassing the AI and triggering a lightweight default response.
* **Benefit:** Maximizes token efficiency, prevents API spam, and reduces API costs.

### 🧠 Native Pinecone Vector Memory (Similarity Lookup)
* **Problem:** Identifying repeat leads or duplicate company inquiries usually requires writing complex database search scripts or maintaining external lookup code.
* **Decision:** Utilized Pinecone's native HTTP `/embed` and `/query` endpoints directly in the n8n flow.
  * Generating embeddings and querying the database is done natively using n8n HTTP Request nodes without needing custom microservices.
  * If a historical match is found with $\ge 85\%$ cosine similarity, the old context is dynamically injected into the LLM prompt.
* **Benefit:** Enables the AI to identify returning leads, reference historical communications, and draft highly personalized welcomes (e.g., *"Welcome back! We noticed you reached out last month regarding..."*).

### 🧘 Graceful Degradation & Schema Fail-Safes
* **Problem:** Third-party APIs (Groq, Slack, Pinecone, Airtable) fail, hit rate limits, or return malformed/non-JSON data.
* **Decision:** Built multi-layered defensive measures:
  * **Slack/Pinecone Non-Blocking Path:** Marked all notification and upsert nodes with `onError: continueRegularOutput`. If Slack is down, the database record is still saved; if Pinecone is down, the lead is still qualified.
  * **JS Try/Catch Fallback Node:** Positioned immediately after the Groq node. If the LLM times out, fails, or returns invalid JSON, the system catches the error, marks the lead as `_fallback = true`, applies safe defaults (`lead_score: 0`, `priority_tier: Warm`, `intent_summary: Manual review needed`), and routes it to the team.
* **Benefit:** Zero dropped leads. The workflow is completely crash-proof.

### 🔄 Intelligent Sequential Batch Processing
* **Problem:** Batch uploading (e.g., uploading a 100-row CSV) can trigger concurrent rate-limit locks on downstream LLMs or databases.
* **Decision:** Implemented a sequential loop using n8n's split-in-batch mechanism. The frontend supports JSON, CSV, or triple-newline-separated text blocks. It automatically identifies the format, parses the data, and sends it to the loop. 
* **Benefit:** Naturally rate-limits downstream calls to prevent rate-limit errors and compiles a single, rolled-up batch summary to prevent Slack notification spam.

---

## 3. The Exact AI Prompts Used

The AI integration uses a clean separation between **System Instructions** (which define the persona, constraints, and output schema) and the **User Prompt** (which provides the dynamic lead context and instructions).

### System Prompt
```
You are a B2B lead qualification analyst. Analyze inbound lead data and return a JSON assessment.

You MUST respond with ONLY a valid JSON object containing exactly these fields:

{
  "extracted_fields": {
    "full_name": <string, extracted or mirrored name>,
    "email": <string, extracted or mirrored email>,
    "company_name": <string, extracted or mirrored company>,
    "job_title": <string, extracted or mirrored job title>,
    "company_size": <string, extracted or mirrored company size>,
    "budget_range": <string, extracted or mirrored budget range>,
    "message": <string, extracted or mirrored message>
  },
  "lead_score": <integer 1-100, reflecting overall fit and purchase intent>,
  "priority_tier": <"Hot" | "Warm" | "Cold">,
  "intent_summary": <one sentence describing what the lead wants>,
  "suggested_opener": <1-2 sentence personalized opening for a sales rep's first email>,
  "red_flags": <array of short strings, or empty array if none>
}

Scoring guidelines:
- Hot (75-100): Clear budget signal, urgent timeline, decision-maker title, specific pain point
- Warm (40-74): Some buying signals but missing urgency, budget clarity, or authority
- Cold (1-39): Vague interest, no budget signal, student/research inquiry, or spam indicators

Red flag examples: "no budget signal", "student inquiry", "competitor research", "generic message", "looks like spam", "no company info"

Be conservative — when uncertain, score lower rather than higher.
Do not include any text outside the JSON object.
```

### User Prompt (Dynamic Construction)

Depending on whether the incoming lead is **structured** or **unstructured raw text**, the prompt changes dynamically:

```
Analyze this inbound lead:

[EXTRACTION REQUIREMENT - ONLY INJECTED IF INPUT IS UNSTRUCTURED]
The provided input is raw, unstructured text. You MUST extract the following lead details and populate the 'extracted_fields' object in your JSON:
- 'full_name': Extract their name. If not present, use "Unknown".
- 'email': Extract their email address.
- 'company_name': Extract their company name. If not present, use "Unknown".
- 'job_title': Extract their job title. If not present, use "Unknown".
- 'company_size': Estimate or extract company size (e.g., "1-10", "11-50", "51-200", "201-500", "500+", or "Unknown").
- 'budget_range': Estimate or extract monthly budget range (e.g., "Under $1k/mo", "$1k-$5k/mo", "$5k-$15k/mo", "$15k+/mo", or "Unknown").
- 'message': Extract their core inquiry message or summarize their request.

If structured fields are already provided, 'extracted_fields' should simply mirror the inputs.


[HISTORICAL CONTEXT - ONLY INJECTED IF PINECONE MATCH IS FOUND (>= 85% similarity)]
--- HISTORICAL CONTEXT (SIMILAR PREVIOUS INQUIRY FOUND) ---
This lead (or someone from their company) has contacted us before.
Previous Lead Name: {{ previous_name }}
Previous Company: {{ previous_company }}
Previous Message: "{{ previous_message }}"
Previous Submission Date: {{ previous_date }}
Similarity Score: {{ similarity_score }}%

Task: This is a returning or highly similar inquiry. You MUST factor this historical context into your 'intent_summary' (e.g., explicitly note that this is a repeat/returning lead) and your 'suggested_opener' (e.g., reference their previous inquiry, welcoming them back).


[INPUT DATA]
{{ inputDetails }}
```

---

## 4. Known Limitations

While the system is robust, several real-world limitations exist in this implementation:

1. **Airtable Concurrency:** Airtable has a rate limit of 5 requests per second. While sequential looping protects against this, a high-volume concurrent burst of single webhooks could theoretically hit this limit and return a 429.
2. **Email-Keyed Vector Indexing:** Pinecone vectors are currently upserted using the lead's email address as the record ID. While this naturally prevents duplicate vector blobs for the same user, it means if a contact sends two entirely different inquiries weeks apart, the second inquiry will overwrite the first in Pinecone.
3. **Static Cosine Threshold:** The vector match threshold is hardcoded in the configuration node at `0.85`. This is highly effective but does not adapt dynamically to varying message lengths (shorter messages naturally yield skewed cosine distances).
4. **Basic CSV Parser:** The dashboard's built-in CSV parser splits lines by commas. While optimized for simple sheets, it does not handle cells containing literal commas surrounded by quotation marks correctly.
5. **No Persistent Message Queue (Dead-Letter Queue):** If the n8n instance itself crashes mid-execution (e.g., server outage), there is no message broker (like RabbitMQ or Redis) to store and retry the failed webhook payload.

---

## 5. What I’d Improve Given More Time

If deployed in a high-scale enterprise environment, I would implement the following enhancements:

* **Queue-Based Event Brokerage (RabbitMQ / Redis):** Introduce an event queue immediately behind the webhook trigger. Incoming leads would be acknowledged instantly with a `202 Accepted`, and workers would consume the queue. This guarantees zero message loss even if n8n, Airtable, or Groq experience prolonged downtime.
* **Hybrid Vector Search:** Upgrade the Pinecone query to use hybrid search (combining dense vector embeddings with sparse BM25 keyword matching) to catch specific matching company names or domain keywords that purely semantic models might miss.
* **Automatic Outreach Execution (Human-in-the-Loop):** Add interactive buttons directly to the Slack notification cards (using Slack Block Kit) allowing sales reps to click **"Approve & Send Draft Opener"** or **"Send Low-Context Template"**. This would trigger a sub-workflow that dynamically emails the lead via SendGrid/HubSpot.
* **JWT-Based OAuth Authentication:** Replace the static shared secret check with short-lived JWTs (JSON Web Tokens) generated by the main application server, improving security rotating keys dynamically.
* **Robust CSV Parsing:** Replace the lightweight custom frontend CSV parser with a robust, industry-standard library like `PapaParse` to support complex spreadsheet formats and encodings.

---

## 6. Setup & Installation Instructions

### n8n Backend Setup
1. Open your n8n instance, click **Canvas Menu** -> **Import from File**, and select [lead_qualification.json](file:///c:/Users/rahid/Desktop/aspiretss/lead_qualification.json).
2. Configure credentials in the workflow canvas:
   * **Groq API Key:** Create a `Header Auth` credential named `Groq API Key` (Header: `Authorization`, Value: `Bearer YOUR_API_KEY`).
   * **Airtable Token:** Create an `Airtable Personal Access Token API` credential.
   * **Slack Bot Token:** Create a `Slack API` credential using your Slack App's `xoxb-...` bot token.
3. Double-click the **Credentials & Config** node (located at the beginning of the flow) and populate the configuration variables:
   * Set your Airtable API Keys, Base ID, and Index Host.
   * Customize Slack channels (e.g., `#leads-hot`, `#leads-standard`, `#leads-low-context`, `#lead-errors`).
4. Toggle the workflow to **Active**.

### Pinecone Setup
1. Register/Login to [pinecone.io](https://www.pinecone.io) and create a free-tier index.
   * **Name:** `leads`
   * **Dimensions:** `1024` (Required for the `multilingual-e5-large` embedding model)
   * **Metric:** `cosine`
2. Copy your **API Key** and **Index Host URL** (e.g., `https://leads-xxxx.svc.us-east1-gcp.pinecone.io`).
3. Paste these values into the **Credentials & Config** node in n8n.

### Next.js Frontend Dashboard Setup
1. Navigate to the `webapp` directory:
   ```bash
   cd webapp
   npm install
   ```
2. Create a `.env.local` file in the `webapp` folder:
   ```env
   N8N_WEBHOOK_URL=http://your-n8n-domain/webhook/lead
   N8N_WEBHOOK_SECRET=lq-4f8a2e6c-9d1b-47f3-b5e0-8c3a71d29f56
   ```
3. Run the development server:
   ```bash
   npm run dev
   ```
4. Open [http://localhost:3000](http://localhost:3000). The dashboard automatically connects to your backend proxy. You can use the settings panel to test connections.

---

## 7. Testing & Verification

The repository contains automated and manual testing paths to verify all pipeline branches.

### Automated PowerShell Test Suite
An automated test runner is provided in the root directory. To run it:
1. Rename `.env.example` to `.env`.
2. Edit `.env` and set `WEBHOOK_URL` to your active n8n production webhook endpoint.
3. Open PowerShell and execute the test runner:
   ```powershell
   .\run_tests.ps1
   ```

The script automatically executes **5 distinct test cases** and verifies their response codes and payloads:
* **Test 1: Happy Path (AI Scored):** Sends a high-intent lead. Verifies dynamic scoring, Airtable appending, and Slack channel routing.
* **Test 2: Validation Error:** Sends a lead missing the email field. Verifies that n8n blocks the LLM call, returns a `400 Bad Request`, and notifies `#lead-errors`.
* **Test 3: Low Context Lead:** Sends a message shorter than 10 characters ("hi"). Verifies that it skips the AI, scores a default `0`, and routes to `#leads-low-context`.
* **Test 4: Spam/Unqualified Lead:** Sends a student research inquiry. Verifies that the LLM successfully flags it as `Cold` with red flags (e.g., `"student inquiry"`).
* **Test 5: Batch Processing:** Sends a mixed array of 3 leads. Verifies that n8n runs them in a loop, rate-limits processing, posts a single aggregated summary message to Slack, and returns a compiled batch report.

---

## 8. Repository Structure

```
├── lead_qualification.json       # Exported advanced n8n workflow
├── test_payloads/
│   ├── happy_path.json           # High-intent lead payload
│   ├── missing_message.json      # Missing message payload (invalid)
│   ├── low_context.json          # Short message ("hi") payload
│   ├── spam.json                 # Student inquiry payload
│   └── batch_leads.json          # Mixed batch array payload
├── run_tests.ps1                 # Automated PowerShell test runner
├── .env.example                  # Environment template for local tests
├── .gitignore
├── README.md                     # This documentation file
└── webapp/                       # Next.js web application
    ├── app/
    │   ├── api/lead/route.js     # Secure serverless API proxy
    │   ├── globals.css           # Premium dark-mode styling
    │   ├── layout.js             # HTML layout & SEO metadata
    │   └── page.js               # Dynamic interactive dashboard
    └── package.json
```
