# ==============================================================================
# run_tests.ps1 — Test runner for the Lead Qualification n8n workflow
# ==============================================================================
# Usage:
#   1. Copy .env.example to .env and fill in WEBHOOK_URL and WEBHOOK_SECRET
#   2. Activate the workflow in n8n
#   3. Run: ./run_tests.ps1
# ==============================================================================

# Load .env file
$envFile = Join-Path $PSScriptRoot ".env"
if (-Not (Test-Path $envFile)) {
    Write-Host "ERROR: .env file not found. Copy .env.example to .env and fill in your values." -ForegroundColor Red
    exit 1
}

Get-Content $envFile | ForEach-Object {
    if ($_ -match '^\s*([^#][^=]+)=(.*)$') {
        $key = $matches[1].Trim()
        $val = $matches[2].Trim()
        Set-Variable -Name $key -Value $val
    }
}

if (-Not $WEBHOOK_URL -or -Not $WEBHOOK_SECRET) {
    Write-Host "ERROR: WEBHOOK_URL and WEBHOOK_SECRET must be set in .env" -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "============================================" -ForegroundColor Cyan
Write-Host "  Lead Qualification Workflow — Test Runner" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan
Write-Host "Webhook URL: $WEBHOOK_URL"
Write-Host ""

$testFiles = @(
    @{ Name = "Happy Path (high-intent lead)"; File = "test_payloads/happy_path.json" },
    @{ Name = "Missing Message (validation rejection)"; File = "test_payloads/missing_message.json" },
    @{ Name = "Low Context (skip AI)"; File = "test_payloads/low_context.json" },
    @{ Name = "Spam / Student Inquiry"; File = "test_payloads/spam.json" },
    @{ Name = "Batch Leads (Option B - sequential loop)"; File = "test_payloads/batch_leads.json" }
)

foreach ($test in $testFiles) {
    $filePath = Join-Path $PSScriptRoot $test.File
    if (-Not (Test-Path $filePath)) {
        Write-Host "SKIP: $($test.File) not found" -ForegroundColor Yellow
        continue
    }

    Write-Host "--------------------------------------------" -ForegroundColor DarkGray
    Write-Host "TEST: $($test.Name)" -ForegroundColor Yellow
    Write-Host "File: $($test.File)" -ForegroundColor DarkGray
    Write-Host ""

    $body = Get-Content $filePath -Raw
    $headers = @{
        "Content-Type" = "application/json"
        "X-Lead-Webhook-Secret" = $WEBHOOK_SECRET
    }

    try {
        $response = Invoke-RestMethod -Uri $WEBHOOK_URL -Method POST -Body $body -Headers $headers -ErrorAction Stop
        Write-Host "RESPONSE:" -ForegroundColor Green
        $response | ConvertTo-Json -Depth 5 | Write-Host
    }
    catch {
        $statusCode = $_.Exception.Response.StatusCode.value__
        Write-Host "HTTP $statusCode" -ForegroundColor $(if ($statusCode -ge 400) { "Red" } else { "Green" })
        if ($_.ErrorDetails.Message) {
            Write-Host $_.ErrorDetails.Message
        } else {
            Write-Host $_.Exception.Message
        }
    }
    Write-Host ""
}

Write-Host "============================================" -ForegroundColor Cyan
Write-Host "  All tests complete!" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Next steps:" -ForegroundColor DarkGray
Write-Host "  1. Check n8n Executions view for detailed run logs" -ForegroundColor DarkGray
Write-Host "  2. Verify Airtable rows were created" -ForegroundColor DarkGray
Write-Host "  3. Verify Slack messages were sent" -ForegroundColor DarkGray
