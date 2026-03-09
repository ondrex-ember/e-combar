import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'

// 1. NAČTENÍ KLÍČE (Z Environment Variables ve Vercelu)
const API_KEY = process.env.API_KEY 

// --- 1. VÝDEJ ÚKOLŮ (Metoda GET) ---
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const key = searchParams.get('apiKey')
  const aggregator = searchParams.get('aggregator')

  // DIAGNOSTIKA do logů Vercelu
  console.log("--- GET REQUEST ---")
  console.log("Poslaný klíč:", key)
  console.log("Klíč v systému:", API_KEY ? "JE NASTAVEN" : "CHYBÍ V NASTAVENÍ!")

  if (key !== API_KEY) {
    return NextResponse.json({ error: "Unauthorized", detail: "Klíče se neshodují" }, { status: 401 })
  }
  
  if (!aggregator) {
    return NextResponse.json({ error: 'Missing aggregator' }, { status: 400 })
  }

  // Najdeme aktivní zdroje v Supabase
  const { data, error } = await supabase
    .from('data_sources')
    .select('eshop_id, source_url')
    .eq('aggregator_name', aggregator)
    .eq('is_active', true)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data || [])
}

// --- 2. PŘÍJEM DAT (Metoda POST) ---
export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { eshopId, aggregator, url, reviews, apiKey } = body 

    // Kontrola klíče v POST
    if (apiKey !== API_KEY) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    if (!reviews || !Array.isArray(reviews) || reviews.length === 0) {
      return NextResponse.json({ error: "Nebyla přijata žádná data s recenzemi." }, { status: 400 })
    }

  // Matematické zpracování sentimentu (Skóre zůstává)
    const totalStars = reviews.reduce((sum: number, rev: any) => sum + (parseFloat(rev.rating) || 0), 0)
    const aiScore = ((totalStars / reviews.length) * 2).toFixed(1)

    // --- DEEP CODING: MECHANIKA BUBLIN PRO GAS ---
    const prosTexts: string[] = []
    const consTexts: string[] = []

    reviews.forEach((rev: any) => {
      // Projdeme všechny texty, co nám Golem poslal, a pokud jsou to smysluplné věty (>10 znaků), uložíme je.
      (rev.pros || []).forEach((p: string) => { 
        if (p && p.trim().length > 10) prosTexts.push(p.trim()) 
      });
      (rev.cons || []).forEach((c: string) => { 
        if (c && c.trim().length > 10) consTexts.push(c.trim()) 
      });
    })

    // Žádné složité počítání frekvence, prostě vezmeme první 3 plnohodnotné texty
    const topPros = prosTexts.slice(0, 3)
    const topCons = consTexts.slice(0, 3)

    // Uložení do Supabase
    const { error } = await supabase.from('evaluations').insert({
      eshop_id: parseInt(eshopId),
      score: parseFloat(aiScore),
      top_pros: topPros.length > 0 ? topPros : ['Dobré hodnocení'],
      top_cons: topCons.length > 0 ? topCons : ['Bez výrazných negativ'],
      source_name: aggregator,
      source_url: url,
      reviews_count: reviews.length
    })

    if (error) throw error
    return NextResponse.json({ success: true, score: aiScore })

  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
