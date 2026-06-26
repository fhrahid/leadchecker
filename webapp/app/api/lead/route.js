import { NextResponse } from 'next/server';

// ==========================================================================
// POST: Submit single or batch leads
// ==========================================================================
export async function POST(request) {
  try {
    const body = await request.json();
    
    // Read config from custom headers (client settings) or env variables (production)
    const n8nWebhookUrl = (request.headers.get('x-n8n-webhook-url') || process.env.N8N_WEBHOOK_URL || '').trim();
    const n8nWebhookSecret = (request.headers.get('x-n8n-webhook-secret') || process.env.N8N_WEBHOOK_SECRET || '').trim();

    if (!n8nWebhookUrl) {
      return NextResponse.json(
        { error: 'n8n Webhook URL is not configured. Please set it in the Settings panel or server environment variables.' },
        { status: 400 }
      );
    }

    // Call n8n production webhook (POST)
    const response = await fetch(n8nWebhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Lead-Webhook-Secret': n8nWebhookSecret || '',
      },
      body: JSON.stringify(body),
    });

    const contentType = response.headers.get('content-type') || '';
    let responseData = {};

    if (contentType.includes('application/json')) {
      responseData = await response.json();
    } else {
      const text = await response.text();
      responseData = { message: text };
    }

    return NextResponse.json(responseData, { status: response.status });

  } catch (error) {
    console.error('API Proxy POST Error:', error);
    return NextResponse.json(
      { error: 'Failed to connect to n8n webhook. Please check your Webhook URL, network connection, and server logs.', details: error.message },
      { status: 500 }
    );
  }
}

// ==========================================================================
// GET: Test/Verify connection to the n8n webhook
// ==========================================================================
export async function GET(request) {
  try {
    // Read config from custom headers (client settings) or env variables (production)
    const n8nWebhookUrl = (request.headers.get('x-n8n-webhook-url') || process.env.N8N_WEBHOOK_URL || '').trim();
    const n8nWebhookSecret = (request.headers.get('x-n8n-webhook-secret') || process.env.N8N_WEBHOOK_SECRET || '').trim();

    if (!n8nWebhookUrl) {
      return NextResponse.json(
        { error: 'n8n Webhook URL is not configured.' },
        { status: 400 }
      );
    }

    // Ping the n8n webhook using GET and pass the secret
    // n8n Auth Check will accept GET, verify the secret, and return a connection confirmation
    const url = new URL(n8nWebhookUrl);
    url.searchParams.append('secret', n8nWebhookSecret || '');

    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        'X-Lead-Webhook-Secret': n8nWebhookSecret || '',
      }
    });

    const contentType = response.headers.get('content-type') || '';
    let responseData = {};

    if (contentType.includes('application/json')) {
      responseData = await response.json();
    } else {
      const text = await response.text();
      responseData = { message: text };
    }

    return NextResponse.json(responseData, { status: response.status });

  } catch (error) {
    console.error('API Proxy GET Error:', error);
    return NextResponse.json(
      { error: 'Failed to reach the n8n webhook. The server may be offline, or the URL is incorrect.', details: error.message },
      { status: 500 }
    );
  }
}
