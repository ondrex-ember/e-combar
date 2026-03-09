import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'

export async function POST(req: Request) {
  try {
    const { url, eshopId, aggregator } = await req.json()

    if (!url || !eshopId || !aggregator) {
      return NextResponse.json({ error: 'Chybí povinné parametry (URL, ID e-shopu nebo Agregátor)' }, { status: 400 })
    }

    const response = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" }
    })
    const html = await response.text()

    let rawReviews: any[] = []

    if (aggregator.toLowerCase().includes('trustpilot')) {
      const nextDataMatch = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/)
      if (!nextDataMatch) return NextResponse.json({ error: 'Nenalezeny Trustpilot recenze.' }, { status: 400 })
      
      const fullData = JSON.parse(nextDataMatch[1])
      rawReviews = fullData.props.pageProps.reviews || []
    } else {
      return NextResponse.json({ error: `Přímé vytěžení pro ${aggregator} zatím není zkalibrováno.` }, { status: 400 })
    }

    if (rawReviews.length === 0) {
      return NextResponse.json({ error: 'E-shop nemá na této URL žádné recenze.' }, { status: 400 })
    }

    // --- DEEP CODING: MECHANIKA BUBLIN ---
    let totalStars = 0
    const prosTexts: string[] = []
    const consTexts: string[] = []

    rawReviews.forEach((r: any) => {
      totalStars += r.rating
      
      // Kontrola, zda recenze vůbec obsahuje text
      const text = r.text ? r.text.trim() : ""
      
      if (text.length > 10) { // Ignorujeme jednoslovné výkřiky
        // Oříznutí pro bublinu na cca 150 znaků, aby nerozbila UI
        const snippet = text.length > 150 ? text.substring(0, 150) + '...' : text

        // Rozdělení podle hodnocení
        if (r.rating >= 4) {
          prosTexts.push(snippet)
        } else if (r.rating <= 3) {
          consTexts.push(snippet)
        }
      }
    })

    const aiScore = ((totalStars / rawReviews.length) * 2).toFixed(1)

    // Vybereme první 3 reálné texty (nebo méně, pokud jich tolik není)
    const topPros = prosTexts.slice(0, 3)
    const topCons = consTexts.slice(0, 3)

    // Záchranná brzda: Pokud náhodou e-shop nemá žádná pozitiva/negativa, 
    // dáme tam zástupný text, aby React na frontendu nespadl na prázdném poli.
    if (topPros.length === 0) topPros.push('Spokojenost zákazníků')
    if (topCons.length === 0) topCons.push('Bez výrazných negativ')

    // --- ULOŽENÍ DO DATABÁZE ---
    const { error } = await supabase.from('evaluations').insert({
      eshop_id: parseInt(eshopId),
      score: parseFloat(aiScore),
      top_pros: topPros, // Zde se ukládají texty pro bubliny!
      top_cons: topCons, // Zde se ukládají texty pro bubliny!
      source_name: aggregator,
      source_url: url,
      reviews_count: rawReviews.length
    })

    if (error) throw error

    return NextResponse.json({ success: true, score: aiScore, count: rawReviews.length })

  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
