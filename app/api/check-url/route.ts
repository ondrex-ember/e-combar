import { NextResponse } from 'next/server';

export async function GET(req: Request) {
    const { searchParams } = new URL(req.url);
    const targetUrl = searchParams.get('url');

    if (!targetUrl) return NextResponse.json({ error: 'No URL provided' }, { status: 400 });

    try {
        const res = await fetch(targetUrl, {
            // Používáme User-Agent, protože některé e-shopy blokují prázdné boty
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; EcombarBot/1.0)' }
        });

        const contentType = res.headers.get('content-type') || '';
        
        // Stáhneme jen prvních pár znaků pro bezpečné ověření bez přetížení paměti
        const textBuffer = await res.arrayBuffer();
        const textPreview = new TextDecoder('utf-8').decode(textBuffer.slice(0, 500)).toLowerCase().trim();

        // Pokud to vrátí 200, je to HTML nebo XML?
        const isActuallyHtml = textPreview.includes('<!doctype html') || textPreview.includes('<html');
        const isActuallyXml = textPreview.startsWith('<?xml') || contentType.includes('xml') || contentType.includes('csv');

        // Ignoruj "Soft 404" stránky
        const isLive = res.status === 200 && !isActuallyHtml && isActuallyXml;

        return NextResponse.json({
            isLive,
            status: res.status,
            contentType
        });
    } catch (error) {
        return NextResponse.json({ isLive: false, error: 'Failed' }, { status: 500 });
    }
}
