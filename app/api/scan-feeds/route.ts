import { NextRequest, NextResponse } from 'next/server';
import axios from 'axios';

// Pomocné funkce
const chunkArray = <T,>(arr: T[], size: number): T[][] => {
    return Array.from({ length: Math.ceil(arr.length / size) }, (v, i) =>
        arr.slice(i * size, i * size + size)
    );
};

const generatePaths = () => {
    const brands = ['heureka', 'zbozi', 'google', 'google-nakupy', 'google-shopping', 'facebook', 'glami', 'favi', 'biano'];
    const langs = ['cz', 'sk', 'en', 'de', 'hu', 'ro', 'pl', 'fr', 'it', 'no', 'nl'];
    const years = [2021, 2022, 2023, 2024, 2025, 2026];
    const separators = ['-', '_', ''];
    
    let paths = ['/sitemap.xml', '/products.xml', '/feed.xml', '/export.xml', '/shoptet/heureka.xml', '/shoptet/zbozi.xml', '/rss/export-heureka.xml', '/wc-api/v3/google-shopping-feed'];

    brands.forEach(brand => {
        paths.push(`/${brand}.xml`); paths.push(`/${brand}.csv`);
        langs.forEach(lang => {
            separators.forEach(sep => {
                paths.push(`/${brand}${sep}${lang}.xml`);
                years.forEach(year => {
                    paths.push(`/${brand}${sep}${year}.xml`);
                    paths.push(`/${brand}${sep}${lang}${sep}${year}.xml`);
                });
            });
        });
    });
    return [...new Set(paths)];
};

type ResultItem = { url: string; source: string; status?: string; contentType?: string };

export async function GET(req: NextRequest) {
    const { searchParams } = new URL(req.url);
    let targetUrl = searchParams.get('url');

    if (!targetUrl) {
        return NextResponse.json({ error: 'Chybí parametr URL' }, { status: 400 });
    }

    if (!targetUrl.startsWith('http')) targetUrl = 'https://' + targetUrl;
    targetUrl = targetUrl.replace(/\/$/, "");

    const results: ResultItem[] = [];
    const axiosConfig = { 
        timeout: 5000, 
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0 Safari/537.36' } 
    };

    try {
        const robotsRes = await axios.get(`${targetUrl}/robots.txt`, axiosConfig);
        const foundInRobots = robotsRes.data.match(/[a-zA-Z0-9\/\-_.]+\.xml/g) || [];
        foundInRobots.forEach((p: string) => {
            const fullPath = p.startsWith('http') ? p : targetUrl + (p.startsWith('/') ? p : '/' + p);
            results.push({ url: fullPath, source: 'robots.txt' });
        });
    } catch (e) {
        // robots.txt nenalezen nebo timeout
    }

    const combinedPaths = generatePaths();
    combinedPaths.forEach(p => {
        const fullPath = targetUrl + p;
        if (!results.find(r => r.url === fullPath)) results.push({ url: fullPath, source: 'Combinator' });
    });

    const finalLiveFeeds: ResultItem[] = [];
    const chunks = chunkArray(results, 20);

    for (let i = 0; i < chunks.length; i++) {
        const chunkPromises = chunks[i].map(async (item) => {
            try {
                const response = await axios.head(item.url, axiosConfig);
                const contentType = response.headers['content-type'] || '';
                if (response.status === 200 && (contentType.includes('xml') || contentType.includes('csv'))) {
                    item.status = '✅ LIVE';
                    item.contentType = contentType;
                    return item;
                }
            } catch (e) {}
            return null;
        });

        const resolvedChunk = await Promise.all(chunkPromises);
        resolvedChunk.forEach(r => {
            if (r !== null) finalLiveFeeds.push(r);
        });
        
        // Stealth pauza
        await new Promise(resolve => setTimeout(resolve, 150)); 
    }

    return NextResponse.json(finalLiveFeeds);
}
