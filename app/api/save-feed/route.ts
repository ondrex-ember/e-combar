import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js'; // Předpokládám tvůj existující Supabase stack

// Pokud nemáš supabase-js, nainstaluješ: npm install @supabase/supabase-js
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const supabase = createClient(supabaseUrl, supabaseKey);

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { domain, feed_url, content_type } = body;

        if (!domain || !feed_url) {
            return NextResponse.json({ error: 'Chybí data' }, { status: 400 });
        }

        // Zkontrolujeme, jestli už tento přesný feed v databázi nemáme (prevence duplikátů)
        const { data: existingFeed } = await supabase
            .from('discovered_feeds')
            .select('id')
            .eq('feed_url', feed_url)
            .single();

        if (existingFeed) {
            return NextResponse.json({ message: 'Již existuje, přeskakuji.' });
        }

        // Pokud neexistuje, uložíme ho
        const { error } = await supabase
            .from('discovered_feeds')
            .insert([{ domain, feed_url, content_type, discovered_at: new Date().toISOString() }]);

        if (error) throw error;

        return NextResponse.json({ success: true });
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}
