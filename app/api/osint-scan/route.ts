import { NextResponse } from 'next/server';

export async function GET(req: Request) {
    const { searchParams } = new URL(req.url);
    const targetUrl = searchParams.get('url');

    if (!targetUrl) return NextResponse.json({ error: 'No URL provided' }, { status: 400 });

    const foundLinks = new Set<string>();

    try {
        const headers = { 'User-Agent': 'Mozilla/5.0 (compatible; EcombarOsintBot/1.0)' };

        // 1. Zkoumání robots.txt a Sitemap
        try {
            const robotsRes = await fetch(`${targetUrl}/robots.txt`, { headers });
            if (robotsRes.status === 200) {
                const robotsText = await robotsRes.text();
                // Hledáme direktivu Sitemap:
                const sitemapMatches = robotsText.matchAll(/Sitemap:\s*(https?:\/\/[^\s]+)/gi);
                for (const match of sitemapMatches) {
                    foundLinks.add(match[1]);
                }
                // Hledáme cokoliv v robots.txt, co končí na .xml nebo .csv
                const fileMatches = robotsText.matchAll(/(\/[^\s]+\.(xml|csv))/gi);
                for (const match of fileMatches) {
                    foundLinks.add(targetUrl + match[1]);
                }
            }
        } catch (e) { /* Ignorujeme chyby robots.txt */ }

        // 2. Scraping HTML zdrojového kódu hlavní stránky
        try {
            const htmlRes = await fetch(targetUrl, { headers });
            if (htmlRes.status === 200) {
                const htmlText = await htmlRes.text();
                // Hledáme všechny href="..." nebo src="..." obsahující .xml nebo .csv
                const linkMatches = htmlText.matchAll(/(?:href|src)=["']([^"']+\.(?:xml|csv))["']/gi);
                for (const match of linkMatches) {
                    let link = match[1];
                    // Normalizace odkazu
                    if (link.startsWith('/')) {
                        link = targetUrl + link;
                    } else if (!link.startsWith('http')) {
                        link = targetUrl + '/' + link;
                    }
                    foundLinks.add(link);
                }
            }
        } catch (e) { /* Ignorujeme chyby HTML */ }

        return NextResponse.json({
            links: Array.from(foundLinks)
        });

    } catch (error) {
        return NextResponse.json({ links: [] }, { status: 500 });
    }
}
