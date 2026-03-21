import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    let { url } = body;

    if (!url) {
      return NextResponse.json({ error: 'URL is required' }, { status: 400 });
    }

    if (!/^https?:\/\//i.test(url)) {
      url = 'https://' + url;
    }

    console.log(`🔍 [Compliance Scanner] Starting audit for: ${url}`);

    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9,cs;q=0.8,de;q=0.7',
      },
      signal: AbortSignal.timeout(10000)
    });

    // OCHRANA PŘED ANTI-BOT SYSTÉMY (Cloudflare, WAF)
    if (response.status === 403 || response.status === 503 || response.status === 401) {
      console.log(`🛡️ Anti-bot protection detected at ${url} (Status: ${response.status})`);
      return NextResponse.json({
        success: true,
        data: {
          scannedUrl: url,
          isProtected: true, // Speciální vlajka pro náš frontend
          platform: { isShoptet: false, isUsercentrics: false, isUpgates: false, isWooCommerce: false },
          cookies: { hasCMP: false, detectedPlatforms: [], shoptetHasReject: false, ucHasReject: false, upgatesHasReject: false, wooHasReject: false },
          legalNotice: { hasVATorID: false, hasEmail: false, impressumUrlFound: null },
          terms: { tcUrlFound: null, has14DayRule: false }
        }
      });
    }

    if (!response.ok) {
      throw new Error(`Nepodařilo se načíst web. HTTP Status: ${response.status}`);
    }

    const html = await response.text();
    const lowerHtml = html.toLowerCase();

    // --- PILLAR 1: COOKIES (CMP & PLATFORM DETECTION) ---
    const cmps = ['cookiebot', 'onetrust', 'cookieyes', 'didomi', 'usercentrics', 'klaro', 'tarteaucitron', 'complianz', 'cookie-notice'];
    const foundCMPs = cmps.filter(cmp => lowerHtml.includes(cmp));
    
    // SHOPTET
    const isShoptet = lowerHtml.includes('shoptet') || html.includes('js-siteCookies');
    let shoptetHasReject = false;
    if (isShoptet) {
      shoptetHasReject = html.includes('data-testid="buttonCookiesReject"') || 
                         html.includes('value="reject"') || 
                         html.includes('Odmítnout');
    }

    // USERCENTRICS
    const isUsercentrics = lowerHtml.includes('usercentrics') || html.includes('data-testid="uc-container"') || html.includes('id="uc-center-container"');
    if (isUsercentrics && !foundCMPs.includes('usercentrics')) {
        foundCMPs.push('usercentrics');
    }
    let ucHasReject = false;
    if (isUsercentrics) {
        ucHasReject = html.includes('data-testid="uc-deny-all-button"') || 
                      html.includes('id="uc-btn-deny-banner"') ||
                      (html.includes('uc-container') && html.includes('Odmítnout'));
    }

    // UPGATES
    const isUpgates = html.includes('CaSaveAll') || html.includes('CaSettings') || lowerHtml.includes('upgates');
    let upgatesHasReject = false;
    if (isUpgates) {
        upgatesHasReject = html.includes('CaSaveNone') || 
                           html.includes('ca-btn-dis') || 
                           html.includes('Nesouhlasím');
    }

    // WOOCOMMERCE / WORDPRESS
    const isWooCommerce = lowerHtml.includes('wp-content/plugins/woocommerce') || 
                          lowerHtml.includes('woocommerce-') || 
                          html.includes('wccom-privacy-banner');
    let wooHasReject = false;
    if (isWooCommerce) {
        wooHasReject = html.includes('Reject all') || 
                       html.includes('Odmítnout vše') || 
                       html.includes('Nesouhlasím') ||
                       (html.includes('wccom-privacy-banner') && html.includes('Reject'));
    }

    let hasProfessionalCMP = foundCMPs.length > 0 || isUsercentrics;

    // --- PILLAR 4: LEGAL NOTICE / IMPRESSUM ---
    const hasVAT = /CZ\d{8,10}|SK\d{10}|DE\d{9}|ATU\d{8}|PL\d{10}|IČO|DIČ|VAT|USt-IdNr/i.test(html);
    const hasEmail = /[\w.-]+@[\w.-]+\.\w+/.test(html);
    
    const impressumLinkMatch = html.match(/href=["']([^"']*(impressum|kontakt|about|o-nas|provozovatel|legal)[^"']*)["']/i);
    const impressumUrl = impressumLinkMatch ? impressumLinkMatch[1] : null;

    // --- PILLAR 5: 14-DAY RETURNS (T&C SCAN) ---
    let has14DayRule = false;
    let tcUrl = null;

    const tcLinkMatch = html.match(/href=["']([^"']*(terms|podminky|obchodni-podminky|regulamin|agb|vop)[^"']*)["']/i);
    
    if (tcLinkMatch) {
      let relativeTcUrl = tcLinkMatch[1];
      tcUrl = relativeTcUrl.startsWith('http') ? relativeTcUrl : new URL(relativeTcUrl, url).toString();
      
      try {
        const tcResponse = await fetch(tcUrl, { signal: AbortSignal.timeout(5000) });
        const tcHtml = await tcResponse.text();
        if (/14\s*(dni|dní|days|tagen|dniach)|čtrnáct|fourteen/i.test(tcHtml) && /(odstoupení|vrácení|withdrawal|return|widerruf|zwrot)/i.test(tcHtml)) {
          has14DayRule = true;
        }
      } catch (e) {
        console.log(`⚠️ Could not fetch T&C page: ${tcUrl}`);
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        scannedUrl: url,
        isProtected: false,
        platform: {
          isShoptet: isShoptet,
          isUsercentrics: isUsercentrics,
          isUpgates: isUpgates,
          isWooCommerce: isWooCommerce
        },
        cookies: {
          hasCMP: hasProfessionalCMP,
          detectedPlatforms: foundCMPs,
          shoptetHasReject: shoptetHasReject,
          ucHasReject: ucHasReject,
          upgatesHasReject: upgatesHasReject,
          wooHasReject: wooHasReject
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
