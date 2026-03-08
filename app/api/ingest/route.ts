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

    // Matematické zpracování sentimentu
    const totalStars = reviews.reduce((sum: number, rev: any) => sum + (parseFloat(rev.rating) || 0), 0)
    const aiScore = ((totalStars / reviews.length) * 2).toFixed(1)

    const prosCounter: any = {}; const consCounter: any = {}
    reviews.forEach((rev: any) => {
      (rev.pros || []).forEach((p: string) => { if(p) prosCounter[p] = (prosCounter[p] || 0) + 1 });
      (rev.cons || []).forEach((c: string) => { if(c) consCounter[c] = (consCounter[c] || 0) + 1 });
    })

    const topPros = Object.entries(prosCounter).sort((a: any, b: any) => b[1] - a[1]).slice(0, 3).map(i => i[0])
    const topCons = Object.entries(consCounter).sort((a: any, b: any) => b[1] - a[1]).slice(0, 3).map(i => i[0])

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