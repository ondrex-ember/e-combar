import { NextRequest, NextResponse } from 'next/server';

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const url = searchParams.get('url');

  if (!url) {
    return NextResponse.json(
      { error: 'Missing url parameter' },
      { status: 400 }
    );
  }

  // Validate URL
  try {
    new URL(url);
  } catch {
    return NextResponse.json(
      { error: 'Invalid URL format' },
      { status: 400 }
    );
  }

  // Security: Only allow specific domains (optional)
  const allowedDomains = [
    'cartoon-shop.cz',
    'example.com',
    'docs.google.com',
    // Add your allowed domains here
  ];

  const urlObj = new URL(url);
  const isAllowed = allowedDomains.some(domain => 
    urlObj.hostname.endsWith(domain)
  );

  if (!isAllowed) {
    console.warn('⚠️ Attempting to fetch from non-whitelisted domain:', urlObj.hostname);
    // Uncomment to enforce whitelist:
    // return NextResponse.json(
    //   { error: 'Domain not allowed' },
    //   { status: 403 }
    // );
  }

  try {
    console.log('🌐 Fetching feed from:', url);
    
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'E-combar Feed Analyzer/1.0',
      },
      // Timeout after 30 seconds
      signal: AbortSignal.timeout(30000),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const contentType = response.headers.get('content-type') || '';
    const text = await response.text();

    console.log('✅ Feed fetched successfully:', {
      size: text.length,
      contentType,
    });

    // Return the feed content with CORS headers
    return new NextResponse(text, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET',
        'Cache-Control': 'public, max-age=300', // Cache for 5 minutes
      },
    });

  } catch (error: any) {
    console.error('❌ Error fetching feed:', error.message);
    
    return NextResponse.json(
      { 
        error: 'Failed to fetch feed',
        details: error.message 
      },
      { status: 500 }
    );
  }
}

// Handle OPTIONS for CORS preflight
export async function OPTIONS() {
  return new NextResponse(null, {
    status: 200,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}
