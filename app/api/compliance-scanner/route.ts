import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    let { url } = body;

    if (!url) {
      return NextResponse.json({ error: 'URL is required' }, { status: 400 });
    }

    // Ensure URL has http/https
    if (!/^https?:\/\//i.test(url)) {
      url = 'https://' + url;
    }

    console.log(`🔍 [Compliance Scanner] Starting audit for: ${url}`);

    // 1. Fetch the homepage
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9,cs;q=0.8,de;q=0.7',
      },
      // Timeout po 10 vteřinách, ať bot nevisí
      signal: AbortSignal.timeout(10000)
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch website. HTTP Status: ${response.status}`);
    }

    const html = await response.text();
    const lowerHtml = html.toLowerCase();

    // --- PILLAR 1: COOKIES (CMP DETECTION) ---
    // Hledáme stopy po profi platformách v kódu (Cookiebot, OneTrust, Didomi, CookieYes...)
    const cmps = ['cookiebot', 'onetrust', 'cookieyes', 'didomi', 'usercentrics', 'klaro', 'tarteaucitron', 'complianz'];
    const foundCMPs = cmps.filter(cmp => lowerHtml.includes(cmp));
    const hasProfessionalCMP = foundCMPs.length > 0;

    // --- PILLAR 4: LEGAL NOTICE / IMPRESSUM ---
    // Hledáme IČO, DIČ, VAT, nebo explicitní stránky v patičce
    const hasVAT = /CZ\d{8,10}|SK\d{10}|DE\d{9}|ATU\d{8}|PL\d{10}|IČO|DIČ|VAT|USt-IdNr/i.test(html);
    const hasEmail = /[\w.-]+@[\w.-]+\.\w+/.test(html);
    
    // Zkusíme najít odkaz na "Kontakt" nebo "Impressum"
    const impressumLinkMatch = html.match(/href=["']([^"']*(impressum|kontakt|about|o-nas|provozovatel|legal)[^"']*)["']/i);
    const impressumUrl = impressumLinkMatch ? impressumLinkMatch[1] : null;

    // --- PILLAR 5: 14-DAY RETURNS (T&C SCAN) ---
    let has14DayRule = false;
    let tcUrl = null;

    // Zkusíme najít odkaz na Obchodní podmínky
    const tcLinkMatch = html.match(/href=["']([^"']*(terms|podminky|obchodni-podminky|regulamin|agb|vop)[^"']*)["']/i);
    
    if (tcLinkMatch) {
      let relativeTcUrl = tcLinkMatch[1];
      // Ošetření relativních vs absolutních URL
      tcUrl = relativeTcUrl.startsWith('http') ? relativeTcUrl : new URL(relativeTcUrl, url).toString();
      
      try {
        // Zkusíme stáhnout přímo Obchodní podmínky a najít v nich 14 dnů
        const tcResponse = await fetch(tcUrl, { signal: AbortSignal.timeout(5000) });
        const tcHtml = await tcResponse.text();
        // Hledáme kombinace 14 dnů / fourteen days / 14 dni
        if (/14\s*(dni|dní|days|tagen|dniach)|čtrnáct|fourteen/i.test(tcHtml) && /(odstoupení|vrácení|withdrawal|return|widerruf|zwrot)/i.test(tcHtml)) {
          has14DayRule = true;
        }
      } catch (e) {
        console.log(`⚠️ Could not fetch T&C page: ${tcUrl}`);
      }
    }

    // --- NÁVRAT VÝSLEDKŮ ---
    return NextResponse.json({
      success: true,
      data: {
        scannedUrl: url,
        cookies: {
          hasCMP: hasProfessionalCMP,
          detectedPlatforms: foundCMPs
        },
        legalNotice: {
          hasVATorID: hasVAT,
          hasEmail: hasEmail,
          impressumUrlFound: impressumUrl
        },
        terms: {
          tcUrlFound: tcUrl,
          has14DayRule: has14DayRule
        }
      }
    });

  } catch (error: any) {
    console.error("❌ Compliance Scanner Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
