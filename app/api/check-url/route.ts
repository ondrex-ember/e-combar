import { NextRequest, NextResponse } from 'next/server';
import axios from 'axios';

export async function GET(req: NextRequest) {
    const { searchParams } = new URL(req.url);
    const targetUrl = searchParams.get('url');

    if (!targetUrl) {
        return NextResponse.json({ error: 'Chybí URL' }, { status: 400 });
    }

    try {
        const response = await axios.head(targetUrl, { 
            timeout: 3000,
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0 Safari/537.36' }
        });
        
        const contentType = response.headers['content-type'] || '';
        
        if (response.status === 200 && (contentType.includes('xml') || contentType.includes('csv'))) {
            return NextResponse.json({ isLive: true, contentType });
        }
        
        return NextResponse.json({ isLive: false, status: response.status });
    } catch (e: any) {
        return NextResponse.json({ isLive: false, status: e.response?.status || 'Network Error' });
    }
}
