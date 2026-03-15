'use client'
import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'

export default function AdminPage() {
  const [eshops, setEshops] = useState<any[]>([])
  const [selectedEshop, setSelectedEshop] = useState('')
  const [newEshopName, setNewEshopName] = useState('')
  const [newEshopXmlUrl, setNewEshopXmlUrl] = useState('');
  const [newEshopPublicUrl, setNewEshopPublicUrl] = useState('');
  
  const [aggregators, setAggregators] = useState<any[]>([])
  const [selectedAggregator, setSelectedAggregator] = useState('')
  const [newAggregatorName, setNewAggregatorName] = useState('')


// --- OSTRÝ GOLEM ---
  const [golemStatus, setGolemStatus] = useState('');
  const [golemEshopId, setGolemEshopId] = useState('');
  const [golemAggregator, setGolemAggregator] = useState('');

const testGolema = async () => {
    if (!golemEshopId || !golemAggregator) {
      setGolemStatus('❌ Vyberte prosím E-shop i Zdroj (Agregátor).');
      return;
    }
    setGolemStatus(`🤖 Golem běží těžit ${golemAggregator}...`);
    
    try {
      const res = await fetch('/api/golem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          eshop_id: parseInt(golemEshopId),
          aggregator: golemAggregator // <-- Nově posíláme i jméno zdroje
        }) 
      });
      const data = await res.json();
      
      if (data.success) {
        setGolemStatus(data.message); // Server nám pošle rovnou formátovanou zprávu
        fetchData(); 
      } else {
        setGolemStatus(`❌ Chyba: ${data.error}`);
      }
    } catch (err) {
      setGolemStatus('❌ Ztráta spojení s Golemem.');
    }
  }}

  // --- STAVY PRO TVORBU MULTI-DASHBOARDŮ (TIER 4) ---
  const [multiTitle, setMultiTitle] = useState('')
  const [multiSlug, setMultiSlug] = useState('')
  const [multiItems, setMultiItems] = useState<any[]>([])
  const [multiEshop, setMultiEshop] = useState('')
  const [multiSource, setMultiSource] = useState('')

  // --- NOVÉ STAVY PRO DATOVODY ---
  const [dataSources, setDataSources] = useState<any[]>([])
  const [dsEshopId, setDsEshopId] = useState('')
  const [dsAggregator, setDsAggregator] = useState('')
  const [dsUrl, setDsUrl] = useState('')

  const [sourceUrl, setSourceUrl] = useState('')
  const [rawText, setRawText] = useState('') 
  const [jsonInput, setJsonInput] = useState('')
  const [status, setStatus] = useState('')

  const [editingEshop, setEditingEshop] = useState<any>(null)
  const [isDark, setIsDark] = useState(true)

  useEffect(() => {
    const saved = localStorage.getItem('admin-theme')
    setIsDark(saved !== 'light')
  }, [])

  const toggleTheme = () => {
    setIsDark(prev => {
      const next = !prev
      localStorage.setItem('admin-theme', next ? 'dark' : 'light')
      return next
    })
  }
  
  const fetchData = async () => {
    const { data: eData } = await supabase.from('eshops').select('*').order('name')
    setEshops(eData || [])
    const { data: aData } = await supabase.from('aggregators').select('*').order('name')
    setAggregators(aData || [])
    // Načtení datovodů
    const { data: dsData } = await supabase.from('data_sources').select('*').order('id', { ascending: false })
    setDataSources(dsData || [])
    // Načtení dashboardů
    const { data: dashData } = await supabase.from('shared_dashboards').select('*').order('created_at', { ascending: false })
    setDashboards(dashData || [])
  }

  useEffect(() => { fetchData() }, [])

  // --- STAVY PRO DASHBOARDY ---
  const [dashboards, setDashboards] = useState<any[]>([])

// --- E-SHOPY A AGREGÁTORY ---
  const handleAddEshop = async () => {
    if (!newEshopName) return
    const slug = newEshopName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '')
    
    // Novinka: Rovnou pošleme i XML a veřejnou URL, pokud jsou vyplněné
    const { data, error } = await supabase.from('eshops').insert({ 
      name: newEshopName, 
      slug,
      source_url: newEshopXmlUrl || null,
      public_url: newEshopPublicUrl || null,
      sync_method: newEshopXmlUrl ? 'XML_FEED' : 'MANUAL' // Automatické přepnutí
    }).select()
    
    if (!error) { 
      setNewEshopName(''); 
      setNewEshopXmlUrl(''); // Vyčištění políčka
      setNewEshopPublicUrl(''); // Vyčištění políčka
      await fetchData(); 
      if (data) setSelectedEshop(data[0].id.toString()) 
    }
  }

  const handleDeleteEshop = async (id: number, name: string) => {
    if (!confirm(`⚠️ Opravdu chceš smazat e-shop ${name} a VŠECHNA jeho hodnocení?`)) return
    setStatus('Mažu e-shop...')
    // Golemova data v raw_reviews se smažou sama díky ON DELETE CASCADE v databázi
    await supabase.from('evaluations').delete().eq('eshop_id', id)
    await supabase.from('data_sources').delete().eq('eshop_id', id)
    await supabase.from('eshops').delete().eq('id', id)
    setStatus(`🗑️ E-shop ${name} smazán.`); setSelectedEshop(''); fetchData();
  }

  const handleUpdateEshop = async () => {
    if (!editingEshop) return
    const { error } = await supabase.from('eshops').update({
      name: editingEshop.name,
      homepage_url: editingEshop.homepage_url,
      logo_url: editingEshop.logo_url,
      is_public: editingEshop.is_public,
      // Novinka: Ukládáme XML a veřejnou URL i při úpravě e-shopu
      source_url: editingEshop.source_url,
      public_url: editingEshop.public_url,
      sync_method: editingEshop.source_url ? 'XML_FEED' : 'MANUAL'
    }).eq('id', editingEshop.id)

    if (!error) {
      setEditingEshop(null)
      fetchData()
      setStatus("✅ E-shop upraven.")
    }
  }

  const handleAddAggregator = async () => {
    if (!newAggregatorName) return
    const { data, error } = await supabase.from('aggregators').insert({ name: newAggregatorName }).select()
    if (!error) { setNewAggregatorName(''); await fetchData(); if (data) setSelectedAggregator(data[0].name) }
  }

  const handleDeleteAggregator = async (id: number, name: string) => {
    if (!confirm(`🗑️ Opravdu smazat zdroj ${name}?`)) return
    await supabase.from('aggregators').delete().eq('id', id)
    setSelectedAggregator(''); fetchData();
  } // <-- ZDE BYLA PRVNÍ OPRAVA (SMAZÁNA ZÁVORKA NAVÍC)

  

  // --- SPRÁVA DATOVODŮ (NOVÉ) ---
  const handleAddDataSource = async () => {
    if (!dsEshopId || !dsAggregator || !dsUrl) {
      setStatus('❌ Vyplňte E-shop, Agregátor i URL adresu pro nový datovod.')
      return
    }
    const { error } = await supabase.from('data_sources').insert({
      eshop_id: parseInt(dsEshopId),
      aggregator_name: dsAggregator,
      source_url: dsUrl,
      is_active: true,
      auto_sync: true // Golem má defaultně povolený vjezd
    })
    if (!error) { 
      setDsEshopId(''); setDsUrl(''); 
      setStatus('✅ Datovod úspěšně přidán.');
      fetchData(); 
    } else {
      setStatus(`❌ Chyba: ${error.message}`)
    }
  }

  const handleToggleAutoSync = async (id: number, currentVal: boolean) => {
    const { error } = await supabase.from('data_sources').update({ auto_sync: !currentVal }).eq('id', id)
    if (!error) fetchData()
  }

  const handleDeleteDataSource = async (id: number) => {
    if (!confirm('🗑️ Opravdu smazat tento datovod? Golem sem přestane chodit.')) return
    await supabase.from('data_sources').delete().eq('id', id)
    fetchData()
  }

  const handleForceScrape = async (ds: any) => {
    if (!ds.source_url || !ds.eshop_id || !ds.aggregator_name) {
      setStatus('❌ Datovodu chybí parametry pro těžbu.')
      return
    }
    
    setStatus(`⚡ Odpaluji těžbu pro ${ds.aggregator_name}...`)
    
    try {
      const res = await fetch('/api/admin-scrape', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          url: ds.source_url, 
          eshopId: ds.eshop_id, 
          aggregator: ds.aggregator_name 
        })
      })
      
      const data = await res.json()

      if (!res.ok) {
        setStatus(`❌ Chyba těžby: ${data.error}`)
      } else {
        setStatus(`✅ Úspěch! Vytěženo ${data.count} recenzí. Nové AI skóre: ${data.score}`)
        fetchData() // Refreshneme seznam, aby se projevily změny
      }
    } catch (err) {
      setStatus("❌ Kritická chyba při spojení s těžebním motorem.")
    }
  }

  // --- SPRÁVA VEŘEJNÝCH DASHBOARDŮ ---
  const handleTogglePublish = async (id: any, currentStatus: boolean) => {
    const { error } = await supabase.from('shared_dashboards').update({ is_published: !currentStatus }).eq('id', id)
    if (!error) fetchData()
  }

  const handleDeleteDashboard = async (id: any, profileId: any, slug: string) => {
    // Dvojitá kontrola pro Tier 3 (pokud má vyplněné profileId)
    if (profileId) {
      const heslo = window.prompt(`⚠️ POZOR! Dashboard (/d/${slug}) patří klientskému účtu (Tier 3)!\nPro smazání napište slovo: SMAZAT`);
      if (heslo !== "SMAZAT") {
        setStatus("❌ Mazání klientského dashboardu zrušeno.");
        return;
      }
    } else {
      // Běžná kontrola pro Admin dashboard
      if (!window.confirm(`🗑️ Opravdu smazat admin dashboard /d/${slug}? URL se uvolní pro další použití.`)) return;
    }

    const { error } = await supabase.from('shared_dashboards').delete().eq('id', id)
    if (!error) {
      setStatus(`🗑️ Dashboard /d/${slug} trvale smazán.`);
      fetchData();
    } else {
      setStatus(`❌ Chyba při mazání: ${error.message}`);
    }
  }

  // --- NUKLEÁRNÍ RESET ---
  const handleHardReset = async () => {
    if (!confirm("🚨 VAROVÁNÍ: Smažou se všechny E-SHOPY a RECENZE. Agregátory (zdroje dat) ZŮSTANOU ZACHOVÁNY. Pokračovat?")) return;
    const heslo = prompt("Pro potvrzení formátování napiš slovo: RESET");
    if (heslo !== "RESET") { setStatus("❌ Reset zrušen."); return; }

    setStatus('☢️ Provádím čistku e-shopů a recenzí...');
    const { error } = await supabase.rpc('hard_reset_db');
    
    if (error) {
      setStatus(`❌ Chyba při resetu: ${error.message}`);
    } else {
      setStatus("✨ Databáze je čistá! E-shopy a recenze zmizely, ID začínají od 1. Agregátory zůstaly.");
      setSelectedEshop(''); setJsonInput(''); setSourceUrl(''); setRawText('');
      fetchData(); 
    }
  }
  
  // --- TVORBA MULTI-DASHBOARDŮ (TIER 4) ---
  const handleAddMultiItem = () => {
    if (!multiEshop || !multiSource) return;
    const eshopName = eshops.find(e => e.id.toString() === multiEshop)?.name || 'Neznámý';
    // Přidáme do seznamu
    setMultiItems([...multiItems, { eshop_id: parseInt(multiEshop), source: multiSource, name: eshopName }]);
    // Vyčistíme roletky pro další výběr
    setMultiEshop(''); 
  }

  const handlePublishMulti = async () => {
    if (!multiTitle || !multiSlug || multiItems.length === 0) {
      setStatus('❌ Vyplňte Název, URL adresu a přidejte alespoň jeden e-shop.');
      return;
    }

    setStatus('💾 Ukládám srovnávací dashboard...');
    const safeSlug = multiSlug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');

    const config = {
      type: 'multi',
      title: multiTitle,
      items: multiItems.map(item => ({ eshop_id: item.eshop_id, source: item.source }))
    };

    const { error } = await supabase.from('shared_dashboards').insert({
      slug: safeSlug,
      config: config,
      is_published: true
    });

    if (error) {
      setStatus(`❌ Chyba DB: ${error.message}`);
    } else {
      setStatus(`🎉 Úspěch! Multi-Dashboard žije na: /d/${safeSlug}`);
      setMultiTitle(''); setMultiSlug(''); setMultiItems([]);
      fetchData(); // Refreshne tabulku dashboardů dole
    }
  }

// --- CHYTRÝ KONVERTOR (JASOŇ v4.0 - EUROMASTER) ---
  const handleAutoConvert = () => {
    try {
      if (!rawText) throw new Error("Vlož nejprve zkopírovaný text!");
      if (!selectedAggregator) throw new Error("Vyber nejprve Zdroj dat nahoře!");
      
      const sourceName = selectedAggregator.toLowerCase();
      const finalReviews: any[] = [];

      // MEGA-SLOVNÍKY PRO 20 JAZYKŮ (CZ, EN, DE, FR, ES, IT, SK, PL, HU, SWE, FI, NO, DK, NL, RO, HR, SL, PT, GA, BG)
      
      // 1. Konec recenze (Nahlásit / Report)
      const rxReport = /Melden|Report|Nahlásit|Zgłoś|Signaler|Denunciar|Reportar|Segnala|Rapporteren|Jelentés|Raportează|Anmäl|Rapporter|Ilmoita|Prijavi|Докладвай|Сигнал|Tuairisc/i;
      
      // 2. Začátek textu (Ověřeno / Verified)
      const rxVerified = /Verifiziert|Ověřeno|Overené|Verified|Zweryfikowane|Vérifié|Verificado|Verificato|Geverifieerd|Igazolt|Ellenőrzött|Verificat|Verifierad|Verifisert|Bekræftet|Vahvistettu|Potvrđeno|Preverjeno|Потвърдена|Fíoraithe/i;
      
      // 3. Odpověď obchodu (Reply from)
      const rxReply = /Odpověď od|Odpoveď od|Reply from|Antwort von|Odpowiedź|Réponse|Respuesta|Risposta|Antwoord|Resposta|Răspuns|Válasz|Svar|Vastaus|Odgovor|Отговор/i;
      
      // 4. Balastní tlačítka na webu (Užitečné / Zobrazit více)
      const rxBallast = /hilfreich|mehr anzeigen|useful|show more|pomocny|pokaż więcej|utile|útil|nuttig|hasznos|folositor|användbar|nyttig|hyödyllinen|korisno|lire la suite|leer más|leggi di più|lees meer|tovább|vezi mai|visa mer|vis mer|näytä lisää|prikaži|вижте|užitečn|zobrazit/i;
      

      // 5. Evropské nadávky a stížnosti (Sentiment 2.0) - OPRAVENO BEZ CHAMELEONŮ
      const rxNegative = /poor|bad|terrible|awful|sadly|spoilt|destroy|broken|late|never|špatn|hrůz|nedoporuč|zklam|vadn|rozbit|schlecht|unscharf|enttäuscht|fehler|probleme|wadliwy|uszkodzony|zepsuty|nie polecam|słabo|źle|masakra|mauvais|pire|cassé|roto|pessimo|rotto|slecht|kapot|rossz|hibás|stricat|dårlig|trasig|huono|rikki|loše|slabo|лошо|счупен/i;
      
      // 6. Trustpilot specifikum (Datum zkušenosti / Hodnocení)
      const rxTpDate = /Date of experience|Datum zkušenosti|Zkušenost z|Date de|Fecha de|Data dell|Datum van|Data dośw|Data da|Data exp|Tapasztalat|Oplevelses|Erfarenhets|Opplevelses|Kokemuksen|Datum iskus|Дата на/i;
      const rxTpReviewWord = /review|bewertung|recenze|opini|avis|opinión|recensione|beoordeling|értékelés|recenzie|omdöme|anmeldelse|arvostelu|recenzij|отзив/i;

      if (sourceName.includes('heureka')) {
        // CZ/SK: Ignorujeme texty nad recenzemi
        let cleanText = rawText.replace(/Zobrazit další recenze[\s\S]*/i, '');
        cleanText = cleanText.replace(/Zobraziť ďalšie recenzie[\s\S]*/i, '');

        // CZ/SK: Oddělovač recenzí
        const blocks = cleanText.split(/Ověřený zákazník|Registrovaný uživatel|Overený zákazník|Registrovaný používateľ/i);
        if (blocks.length > 0) blocks.shift();

        blocks.forEach(block => {
          const lines = block.split('\n').map(l => l.trim()).filter(l => l !== '');
          let rating = 3.0; 
          let isRatingSet = false;
          let inReaction = false;
          let contentStarted = false; 
          const validTextLines: string[] = [];

          lines.forEach(line => {
            const lower = line.toLowerCase();
            
            // CZ/SK: Odříznutí reakce obchodu
            if (lower.startsWith('reakce obchodu') || lower.startsWith('reakcia obchodu')) inReaction = true;
            if (inReaction) return;

            const pctMatch = line.match(/^(\d{1,3})\s*%$/);
            if (pctMatch) {
              rating = Math.max(0.5, parseInt(pctMatch[1]) / 20);
              isRatingSet = true;
              contentStarted = true; 
              return; 
            }

            // CZ/SK: Začátek samotné recenze
            if (lower.startsWith('přidáno') || lower.startsWith('pridané') || line.match(/^\d{1,2}\.\s*\d{1,2}\./)) {
              contentStarted = true; 
              return;
            }

            // CZ/SK: Ignorujeme balastní řádky
            if (lower.includes('doporučuje obchod') || lower.includes('odporúča obchod') || lower.startsWith('zboží dorazilo') || lower.startsWith('tovar dorazil')) return; 
            if (!contentStarted) return;
            
            // CZ/SK: Ignorujeme výkřiky do tmy
            const meaningless = ['nic', 'nevím', 'žádná.', 'neviem', 'bez', 'bez.', 'žiadne', 'ziadne'];
            if (line.length > 1 && !meaningless.includes(lower)) {
              validTextLines.push(line);
            }
          });

          if (validTextLines.length > 0) {
            if (!isRatingSet) {
               const txtLower = validTextLines.join(' ').toLowerCase();
               if (txtLower.match(rxNegative)) rating = 1.0;
               // Obohaceno o SK chválu
               else if (txtLower.match(/doporučuji|spokojen|pochvala|skvěl|super|rychl|dík|výborn|odporúčam|spokojnosť|skvel|rýchl/)) rating = 5.0;
            }
            if (rating >= 3.5) finalReviews.push({ rating, pros: validTextLines, cons: [] });
            else finalReviews.push({ rating, pros: [], cons: validTextLines });
          }
        });
      }
      else if (sourceName.includes('zbozi') || sourceName.includes('zboží')) {
        // ZBOŽÍ.CZ SEKÁČEK: Každý blok končí slovem "Nahlásit"
        const blocks = rawText.split(/Nahlásit/i);

        blocks.forEach(block => {
          // Rozsekáme na řádky a vyčistíme hlavičku Zboží.cz
          const lines = block.split('\n')
            .map(l => l.trim())
            .filter(l => 
              l !== '' && 
              !l.match(/Hodnocení obchodu|Všechna|Zápory|Klady|Pouze hodnocení označená|Více info/i)
            );

          if (lines.length < 2) return;

          // 1. Najdeme řádek, který určuje doporučení (určuje základní skóre)
          const recIndex = lines.findIndex(l => l.toLowerCase().includes('doporučuji obchod') || l.toLowerCase().includes('nedoporučuji obchod'));

          if (recIndex !== -1) {
            const recLine = lines[recIndex].toLowerCase();
            // Pokud je tam "ale", dáme 3 hvězdy. Pokud nedoporučuje, dáme 1. Jinak 5.
            let rating = recLine.includes('nedoporučuji') ? 1.0 : (recLine.includes('ale') ? 3.0 : 5.0);

            // 2. Samotný text recenze je vše pod doporučením (ignorujeme prázdné výkřiky typu "nic")
            const textLines = lines.slice(recIndex + 1).filter(l => l.length > 1 && l.toLowerCase() !== 'nic' && l.toLowerCase() !== 'nic nenacházím.');

            let pros: string[] = [];
            let cons: string[] = [];

            // 3. Rozdělení na Klady a Zápory podle pozice
            if (textLines.length === 1) {
              if (rating >= 3.0) pros.push(textLines[0]);
              else cons.push(textLines[0]);
            } else if (textLines.length >= 2) {
              // Zboží dává první řádek jako klad, druhý jako zápor
              pros.push(textLines[0]);
              cons.push(textLines.slice(1).join(' ')); 
            }

            const snippet = textLines.join(' ');
            if (snippet.length > 3) {
              // 4. Univerzální Euro-slovník jako pojistka pro jistotu
              if (snippet.toLowerCase().match(rxNegative)) {
                 rating = Math.min(rating, 2.0); // Srazíme hodnocení, pokud EuroMaster najde nadávku
              }

              finalReviews.push({ rating, pros, cons });
            }
          }
        });
      }
        
      else if (sourceName.includes('trusted')) {
       
        // TS EUROMASTER
        const blocks = rawText.split(rxReport);
        
        blocks.forEach(block => {
          const verifiedSplit = block.split(rxVerified);
          
          if (verifiedSplit.length > 1) {
            let rawReview = verifiedSplit[1];
            rawReview = rawReview.split(rxReply)[0]; // Useknutí reakce
            
            const lines = rawReview.split('\n')
              .map(l => l.trim())
              .filter(l => l.length > 3 && !l.match(rxBallast));

            const snippet = lines.join(' ').trim();
            
            if (snippet.length > 10) {
              let rating = 5.0; 
              if (snippet.toLowerCase().match(rxNegative)) rating = 2.0;

              if (rating >= 4.0) finalReviews.push({ rating, pros: [snippet], cons: [] });
              else finalReviews.push({ rating, pros: [], cons: [snippet] });
            }
          }
        });
      }
      else if (sourceName.includes('trustpilot')) {
        // TP EUROMASTER (hledá "Datum zkušenosti" ve 20 jazycích NEBO "• 1 review" ve 20 jazycích)
        const blockRegex = new RegExp(`(${rxTpDate.source}|•\\s*\\n\\s*\\d+\\s*${rxTpReviewWord.source})`, 'i');
        const blocks = rawText.split(blockRegex);
        
        // Zde jen projdeme bloky, regex split zachová i oddělovače, takže to vezmeme po krocích
        const cleanBlocks = blocks.filter(b => b && b.length > 20 && !b.match(rxTpDate) && !b.match(rxTpReviewWord));

        cleanBlocks.forEach((block) => {
          const customerPart = block.split(rxReply)[0];

          const lines = customerPart.split('\n')
            .map(l => l.trim())
            .filter(l => 
              l.length > 3 && 
              !l.match(rxBallast) &&
              !l.match(/^(rated \d out of \d|hodnoceno \d z \d|bewertet mit \d von \d)/i) && 
              !l.match(/^\d+ (hours|days|day|minutes|months|years|stunden|tagen)/i) && 
              !l.match(/^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\s+\d{1,2},\s+\d{4}/i) 
            );
          
          if (lines.length > 0) {
            const snippet = lines.join(' ');
            
            if (snippet.length > 10) {
              let rating = 4.0; 
              if (snippet.toLowerCase().match(rxNegative)) rating = 2.0;

              if (rating >= 4.0) finalReviews.push({ rating, pros: [snippet], cons: [] });
              else finalReviews.push({ rating, pros: [], cons: [snippet] });
            }
          }
        });
      }

// ==========================================
      // ZDROJ 1: GOOGLE PLAY STORE (EURO MASTER v4.10)
      // ==========================================
      else if (sourceName.includes('play')) {
        // Univerzální oddělovač rozšířen o maďarštinu (Hasznosnak találtad?)
        const rxPlaySplitter = /(Považujete.*užitečný\?|Bolo.*užitočné\?|Was this helpful\?|Fanden.*hilfreich\?|trouvé.*utile\?|resultado.*útil\?|stato.*utile\?|opinia.*przydatna\?|dit.*nuttig\?|Hasznosnak találtad\?)/i;
        
        const blocks = rawText.split(rxPlaySplitter);
        
        // UPGRADOVANÝ DATUMOVÝ CHAMELEON: 
        // 1. Klasický formát (13. prosince 2025 nebo December 13, 2025)
        // 2. HU / Asijský formát (2026. február 21. vagy 2025. 12. 31.)
        const rxPlayDate = /^(\d{1,2}\.?\s+[a-zA-Záčďéěíňóřšťúůýžäöüßôĺľŕćęłńśźżáéíóúàèìòùâêîôû]+\s+\d{4}|[a-zA-Záčďéěíňóřšťúůýžäöüßôĺľŕćęłńśźżáéíóúàèìòùâêîôû]+\s+\d{1,2},?\s+\d{4}|\d{4}\.?\s+[a-zA-Záčďéěíňóřšťúůýžäöüßôĺľŕćęłńśźżáéíóúàèìòùâêîôû]+\s+\d{1,2}\.?|\d{4}\.\s+\d{1,2}\.\s+\d{1,2}\.?)$/i;
        
        // Evropské IT nadávky + HU (lefagy, hiba, akadozik, lassú, használhatatlan, rossz, szar, tortúra, okádék, borzalmas, csalódott)
        const rxAppNegative = /poor|bad|terrible|awful|sadly|broken|late|never|špatn|hrůz|nedoporuč|zklam|vadn|rozbit|schlecht|unscharf|enttäuscht|fehler|probleme|wadliwy|uszkodzony|zepsuty|nie polecam|słabo|źle|masakra|padá|seká|nefunkční|nejde|chyb|nelze|ztráta|nepoužiteln|katastrofa|opruz|zasekne|děs|mrzne|pomaly|ťažšie|zavádzajúci|problém|nefunguje|škoda|lefagy|hiba|akadozik|lassú|használhatatlan|rossz|szar|tortúra|okádék|borzalmas|csalódott|nem működött|sikertelen/i;

        // Balast lajků (odstraníme řádky obsahující čísla a slova jako személy, ember, lid, osob...)
        const rxLikes = /^\d+\s+(lid|člověk|osob|people|person|utilisateurs|usuarios|utenti|gebruikers|osób|személy|ember)/i;

        blocks.forEach(block => {
          if (block.match(rxPlaySplitter)) return;

          const lines = block.split('\n')
            .map(l => l.trim())
            .filter(l => l !== '' && !l.match(rxLikes));
            
          if (lines.length < 2) return;
          
          let lastDateIndex = -1;
          for (let i = lines.length - 1; i >= 0; i--) {
            if (lines[i].match(rxPlayDate)) { lastDateIndex = i; break; }
          }
          
          if (lastDateIndex !== -1 && lastDateIndex < lines.length - 1) {
            const snippet = lines.slice(lastDateIndex + 1).join(' ');
            if (snippet.length > 5) {
              let rating = 5.0; 
              // Speciální detekce IT nadávek pro sražení na 1.5 hvězdy
              if (snippet.toLowerCase().match(rxAppNegative)) rating = 1.5; 
              
              if (rating >= 4.0) finalReviews.push({ rating, pros: [snippet], cons: [] });
              else finalReviews.push({ rating, pros: [], cons: [snippet] });
            }
          }
        });
      }
        
// ==========================================
      // ZDROJ 2 & 3: GOOGLE REVIEWS + GOOGLE MAPS (v4.13 - Geometrická elegance)
      // ==========================================
      else if (sourceName.includes('google') || sourceName.includes('maps') || sourceName.includes('mapy')) {
        const cleanText = rawText.replace(/[\u200B-\u200D\uFEFF\u200E\u200F]/g, '');
        const lines = cleanText.split('\n').map(l => l.trim()).filter(l => l !== '');
        
        const hasVisibleRatings = lines.some(l => l.match(/(?:^|\s)[1-5]\s*\/\s*5(?:$|\s)/));

        if (hasVisibleRatings) {
          // --- VĚTEV A: HVĚZDNÝ TĚŽAŘ (Geometrické ukotvení) ---
          const rxGoogleNegative = /poor|bad|terrible|awful|sadly|broken|late|never|špatn|hrůz|nedoporuč|zklam|vadn|rozbit|schlecht|unscharf|enttäuscht|fehler|probleme|wadliwy|uszkodzony|zepsuty|nie polecam|słabo|źle|masakra|katastrofa|chyb|zbytečn|nedorazil|nereaguje|nekomunikuje|neodepsal|čekám|horší|klam|nepřišl|neprišl|drzost|arogant|vrácení|znič|ztráta|vyhodila|lefagy|hiba|akadozik|lassú|használhatatlan|rossz|szar|tortúra|okádék|borzalmas|csalódott|nem működött|sikertelen/i;
          
          let currentRating = -1;
          let currentTextLines: string[] = [];
          
          for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            
            const ratingMatch = line.match(/(?:^|\s)([1-5])\s*\/\s*5(?:$|\s)/);
            if (ratingMatch) {
              if (currentRating !== -1 && currentTextLines.length > 0) {
                // GEOMETRIE 1: Poslední dva nasbírané řádky před novým skóre patří dalšímu uživateli!
                // Nemilosrdně je odstřihneme, ať jsou v jakémkoliv jazyce (Zdroj recenze / Review from / Avis de...)
                if (currentTextLines.length > 0) currentTextLines.pop(); 
                if (currentTextLines.length > 0) currentTextLines.pop(); 
                
                const snippet = currentTextLines.join(' ').replace(/(?:\.{3}|…)\s*(Více|More|Több|Mehr).*$/i, '').trim();
                
                if (snippet.length > 3) {
                  let finalRating = currentRating;
                  if (finalRating >= 3.0 && snippet.toLowerCase().match(rxGoogleNegative)) finalRating = 1.5; 

                  if (finalRating >= 4.0) finalReviews.push({ rating: finalRating, pros: [snippet], cons: [] });
                  else finalReviews.push({ rating: finalRating, pros: [], cons: [snippet] });
                }
              }
              
              currentRating = parseFloat(ratingMatch[1]);
              currentTextLines = [];
              continue; 
            }

            if (currentRating === -1) continue;

            // GEOMETRIE 2: Časový údaj začíná vždy tečkou ("· před" nebo "· 2 months ago")
            if (line.startsWith('·') || line.match(/^(Nové|New|Neu)$/i)) {
              continue;
            }

            currentTextLines.push(line);
          }
          
          if (currentRating !== -1 && currentTextLines.length > 0) {
            const snippet = currentTextLines.join(' ').replace(/(?:\.{3}|…)\s*(Více|More|Több|Mehr).*$/i, '').trim();
            if (snippet.length > 3) {
              let finalRating = currentRating;
              if (finalRating >= 3.0 && snippet.toLowerCase().match(rxGoogleNegative)) finalRating = 1.5; 
              if (finalRating >= 4.0) finalReviews.push({ rating: finalRating, pros: [snippet], cons: [] });
              else finalReviews.push({ rating: finalRating, pros: [], cons: [snippet] });
            }
          }

        } else {
          // --- VĚTEV B: ČASOVÝ BULDOZER (Formát bez hvězdiček) ---
          const timeUnits = "rok|let|měsíc|mesic|týd|tyd|dn|den|dny|hodin|minut|month|day|year|week|hour|jahr|monat|tag|stund|jour|mois|an|semaine|año|mes|dia|hora|giorno|mese|anno|settimana|jaar|maand|week|dag|uur|månad|vecka|timme|vuosi|kuukausi|viikko|päivä|tunti|godin|mjesec|tjedan|dan|sat|luna|zi|ora";
          const timeDirs = "před|vor|ago|hace|il y a|temu|pred|fa|azt|siden|sitten|prije|pre|acum|ante|Upraveno|Edited";
          const rxTimeUnits = new RegExp(`(${timeUnits})`, 'i');
          const rxTimeDirs = new RegExp(`(${timeDirs})`, 'i');
          const rxStats = /(recenz|review|rezension|opini|avis|průvodce|guide|fotek|fotky|opiniones|recensioni|beoordelingen|értékelés|recenzii|omdömen|anmeldelser|arvostelua|recenzija|отзива)/i;
          const rxGoogleNegative = /poor|bad|terrible|awful|sadly|broken|late|never|špatn|hrůz|nedoporuč|zklam|vadn|rozbit|schlecht|unscharf|enttäuscht|fehler|probleme|wadliwy|uszkodzony|zepsuty|nie polecam|słabo|źle|masakra|katastrofa|chyb|zbytečn|nedorazil|nereaguje|nekomunikuje|neodepsal|čekám|horší|klam|nepřišl|neprišl|drzost|arogant|vrácení|znič|ztráta|vyhodila|lefagy|hiba|akadozik|lassú|használhatatlan|rossz|szar|tortúra|okádék|borzalmas|csalódott|nem működött|sikertelen/i;

          let chunks: string[][] = [];
          let currentChunk: string[] = [];
          let hasStarted = false;

          for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const isTimeLine = line.length < 50 && rxTimeUnits.test(line) && (rxTimeDirs.test(line) || /\d/.test(line));
            
            if (isTimeLine) {
              if (hasStarted) chunks.push(currentChunk);
              currentChunk = [];
              hasStarted = true;
            } else {
              if (hasStarted) currentChunk.push(line);
            }
          }
          if (hasStarted) chunks.push(currentChunk);

          chunks.forEach((chunk, index) => {
            const isLastChunk = (index === chunks.length - 1);
            while (chunk.length > 0 && chunk[chunk.length - 1].match(/^🙏/)) chunk.pop();

            if (!isLastChunk) {
               if (chunk.length > 0 && rxStats.test(chunk[chunk.length - 1])) chunk.pop();
               if (chunk.length > 0 && rxStats.test(chunk[chunk.length - 1])) chunk.pop();
               if (chunk.length > 0) chunk.pop();
            }

            const snippet = chunk.join(' ').replace(/(?:\.{3}|…)\s*(Více|More|Több|Mehr).*$/i, '').trim();
            
            if (snippet.length > 5) {
               let rating = 5.0; 
               if (snippet.toLowerCase().match(rxGoogleNegative)) rating = 1.5; 
               
               if (rating >= 4.0) finalReviews.push({ rating, pros: [snippet], cons: [] });
               else finalReviews.push({ rating, pros: [], cons: [snippet] });
            }
          });
        }
      }
        
      else {
        throw new Error(`Zdroj '${selectedAggregator}' nemá nastavený parser nebo ho Jason nepoznává.`);
      }

      if (finalReviews.length === 0) throw new Error("Nepodařilo se najít žádné recenze. Zkontroluj text.");
      
      setJsonInput(JSON.stringify({ reviews: finalReviews }, null, 2));
      setRawText(''); 
      setStatus(`✨ Nalezeno ${finalReviews.length} čistých recenzí!`);
    } catch (err: any) {
      setStatus(`❌ ${err.message}`);
    }
  }

// --- ZPRACOVÁNÍ A ULOŽENÍ ---
  const handleProcess = async () => {
    try {
      if (!selectedEshop) throw new Error("Vyber e-shop!")
      if (!selectedAggregator) throw new Error("Vyber zdroj dat!")
      if (!jsonInput) throw new Error("Vlož JSON data!")
      if (!sourceUrl || !sourceUrl.startsWith('http')) {
        throw new Error("⚠️ URL zdroje je povinná! Bez odkazu na původní data nemůže být měření označeno jako 'Trusted'.");
      }
      setStatus('Zpracovávám...')
      
      let dataObj;
      try { dataObj = JSON.parse(jsonInput) } catch (e) { throw new Error("Data nejsou platný JSON.") }
      
      const reviews = dataObj.data?.reviews || dataObj.value || dataObj.reviews || dataObj.data?.productDetail?.reviews?.regular;

      if (!reviews || !Array.isArray(reviews)) {
        throw new Error(`⚠️ Formát není známý. Vývojář musí přidat překlad!`)
      }

      const totalStars = reviews.reduce((sum: any, rev: any) => sum + (rev.rating || 0), 0)
      const aiScore = ((totalStars / reviews.length) * 2).toFixed(1)

      const prosCounter: any = {}; const consCounter: any = {};
      reviews.forEach((rev: any) => {
        const plusy = rev.positives || rev.pros || [];
        const minusy = rev.negatives || rev.cons || [];
        plusy.forEach((p: string) => { if(p) prosCounter[p] = (prosCounter[p] || 0) + 1 })
        minusy.forEach((c: string) => { if(c) consCounter[c] = (consCounter[c] || 0) + 1 })
      });

      const topPros = Object.entries(prosCounter).sort((a: any, b: any) => b[1] - a[1]).slice(0, 3).map(i => i[0])
      const topCons = Object.entries(consCounter).sort((a: any, b: any) => b[1] - a[1]).slice(0, 3).map(i => i[0])

      // 1. ZKONTROLUJEME, JESTLI UŽ PRO TENTO E-SHOP A ZDROJ MÁME DATA
      const { data: existingData } = await supabase
        .from('evaluations')
        .select('id')
        .eq('eshop_id', parseInt(selectedEshop))
        .eq('source_name', selectedAggregator)
        .single(); // Hledáme jeden konkrétní řádek

      // 2. PŘIPRAVÍME NÁKLAD (včetně čerstvého časového razítka!)
      const payload = {
        eshop_id: parseInt(selectedEshop),
        score: parseFloat(aiScore),
        top_pros: topPros.length > 0 ? topPros : ['Spokojenost'],
        top_cons: topCons.length > 0 ? topCons : ['Bez negativ'],
        source_name: selectedAggregator,
        source_url: sourceUrl,
        reviews_count: reviews.length,
        // Tady je ten slíbený timestamp pro váš frontend:
        created_at: new Date().toISOString() 
      };

      let error;

      // 3. CHYTRÉ ULOŽENÍ (UPSERT)
      if (existingData) {
        // Záznam existuje -> Přepíšeme ho novými daty a novým časem (UPDATE)
        const { error: updateError } = await supabase
          .from('evaluations')
          .update(payload)
          .eq('id', existingData.id);
        error = updateError;
      } else {
        // Záznam neexistuje -> Vložíme jako nový (INSERT)
        const { error: insertError } = await supabase
          .from('evaluations')
          .insert([payload]);
        error = insertError;
      }

      if (error) throw error
      setStatus(`✅ Uloženo/Aktualizováno pod zdrojem: ${selectedAggregator}`)
      setJsonInput('')
      setSourceUrl('') 
    } catch (err: any) {
      setStatus(`❌ ${err.message}`)
    }
  }

  // --- SDÍLENÉ DASHBOARDY ---
  const handlePublishView = async () => {
    if (!selectedEshop || !selectedAggregator) {
      alert("❌ Nejdřív vyberte E-shop a Zdroj dat nahoře v roletkách!");
      return;
    }

    const customSlug = window.prompt("Zadejte název URL pro tento dashboard (např: report-cewe):");
    if (!customSlug) return;

    setStatus('💾 Ukládám veřejný dashboard...');

    // Očištění URL
    const safeSlug = customSlug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');

    if (safeSlug === 'admin' || safeSlug === 'main') {
      setStatus("❌ Tento název je rezervovaný systémem.");
      return;
    }

    const currentFilters = {
      eshop_id: parseInt(selectedEshop), 
      source: selectedAggregator  
    };

    try {
      // ⚠️ NATVRDO ZAPISUJEME DO DB BEZ KONTROLY UŽIVATELE
      const { error } = await supabase
        .from('shared_dashboards')
        .insert({
          slug: safeSlug,
          config: currentFilters,
          is_published: true
        });

      if (error) {
        if (error.code === '23505') {
          setStatus(`❌ Adresa /d/${safeSlug} už je zabraná. Zkuste jinou.`);
        } else {
          setStatus(`❌ Chyba DB: ${error.message}`);
        }
        return;
      }

      setStatus(`🎉 Úspěch! Dashboard je živý na adrese: /d/${safeSlug}`);
    } catch (error) {
      setStatus("❌ Kritická chyba při ukládání dashboardu.");
    }
  };

  
  const inputCls = `w-full p-2 border rounded text-sm focus:outline-none focus:ring-2 ${
    isDark ? 'bg-slate-800 border-slate-600 text-slate-200 placeholder-slate-500 focus:ring-indigo-600' : 'bg-white border-slate-200 text-slate-800 placeholder-slate-400 focus:ring-indigo-400'
  }`
  const dk = isDark

  return (
    <div className={`min-h-screen transition-colors duration-300 ${dk ? 'bg-slate-950' : 'bg-slate-100'}`}>
    <div className={`max-w-6xl mx-auto p-8 font-sans ${dk ? 'text-slate-200' : 'text-slate-800'}`}>

    {/* HEADER */}
      <div className="flex items-center justify-between mb-8 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className={`text-4xl font-extrabold ${dk ? 'text-slate-100' : 'text-slate-800'}`}>Administrace v3.3</h1>
          <p className="text-slate-500 mt-2">Hlavní velín pro těžbu dat a správu katalogu.</p>
        </div>
        <div className="flex items-center gap-4">
          <a href="/admin-tajne/klienti" className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2 rounded-xl font-bold transition-colors shadow-lg">
            👥 Spravovat Klienty (CRM)
          </a>
          <button onClick={toggleTheme} className={`flex items-center gap-2 px-4 py-2 rounded-xl font-bold text-sm border transition-all ${dk ? 'bg-slate-800 border-slate-700 text-slate-300' : 'bg-white border-slate-200 text-slate-600'}`}>
            {dk ? '☀️ Light mode' : '🌙 Dark mode'}
          </button>
        </div>
      </div>
      {/* HORNÍ ŘADA: E-SHOPY A AGREGÁTORY */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
     {/* SEKCE 1: SPRÁVA E-SHOPŮ */}
        <div className={`p-6 rounded-xl border shadow-sm ${dk ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
          <h2 className={`font-bold text-lg mb-4 font-serif italic ${dk ? 'text-blue-400' : 'text-blue-600'}`}>1. Katalog subjektů</h2>
          
          <div className={`p-4 rounded-lg mb-6 border ${dk ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
            <h3 className={`text-xs font-black uppercase mb-3 ${dk ? 'text-slate-500' : 'text-slate-400'}`}>
              {editingEshop ? '📝 Úprava záznamu' : '➕ Nový subjekt'}
            </h3>
            <div className="space-y-3">
              <input type="text" placeholder="Název e-shopu" className={inputCls} value={editingEshop ? editingEshop.name : newEshopName} onChange={e => editingEshop ? setEditingEshop({...editingEshop, name: e.target.value}) : setNewEshopName(e.target.value)} />
              
              <input type="text" placeholder="URL domovské stránky (https://...)" className={inputCls} value={editingEshop?.homepage_url || ''} onChange={e => setEditingEshop({...editingEshop, homepage_url: e.target.value})} />
              <input type="text" placeholder="URL Loga (čtverec ideálně)" className={inputCls} value={editingEshop?.logo_url || ''} onChange={e => setEditingEshop({...editingEshop, logo_url: e.target.value})} />

              {/* NOVÁ POLE PRO HEUREKU (XML + Veřejný profil) */}
              <input type="text" placeholder="Heureka XML Feed (Tajná URL pro Golema)" className={inputCls} value={editingEshop ? (editingEshop.source_url || '') : newEshopXmlUrl} onChange={e => editingEshop ? setEditingEshop({...editingEshop, source_url: e.target.value}) : setNewEshopXmlUrl(e.target.value)} />
              <input type="text" placeholder="Veřejný profil Heureka (URL pro návštěvníky)" className={inputCls} value={editingEshop ? (editingEshop.public_url || '') : newEshopPublicUrl} onChange={e => editingEshop ? setEditingEshop({...editingEshop, public_url: e.target.value}) : setNewEshopPublicUrl(e.target.value)} />

              {editingEshop && (
                <label className={`flex items-center gap-2 mt-2 text-sm font-bold ${dk ? 'text-slate-300' : 'text-slate-700'}`}>
                  <input type="checkbox" checked={editingEshop.is_public !== false} onChange={e => setEditingEshop({...editingEshop, is_public: e.target.checked})} className="w-4 h-4 text-emerald-600 rounded bg-slate-900 border-slate-700 focus:ring-emerald-500" />
                  👁️ Veřejný subjekt (Zobrazit na hlavní stránce)
                </label>
              )}
              
              <div className="flex gap-2 pt-2">
                {editingEshop ? (
                  <>
                    <button onClick={handleUpdateEshop} className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded font-bold text-sm flex-1 transition-colors">Uložit změny</button>
                    <button onClick={() => setEditingEshop(null)} className="bg-slate-400 hover:bg-slate-500 text-white px-4 py-2 rounded font-bold text-sm transition-colors">Zrušit</button>
                  </>
                ) : (
                  <button onClick={handleAddEshop} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded font-bold text-sm w-full transition-colors">Vytvořit nový</button>
                )}
              </div>
            </div>
          </div>

          <div className={`max-h-60 overflow-y-auto border rounded p-2 text-sm ${dk ? 'border-slate-700 bg-slate-800' : 'border-slate-200 bg-slate-50'}`}>
            {eshops.map(e => (
              <div key={e.id} className={`flex justify-between items-center p-2 border-b last:border-0 group transition-colors ${dk ? 'hover:bg-slate-700 border-slate-700' : 'hover:bg-slate-100 border-slate-100'}`}>
                <div className="flex items-center gap-3">
                  {e.logo_url && <img src={e.logo_url} alt="" className={`w-6 h-6 rounded border object-contain ${dk ? 'border-slate-600 bg-slate-700' : 'border-slate-200 bg-white'}`} />}
                  <div className="flex flex-col">
                    <span className={`font-medium ${dk ? 'text-slate-300' : 'text-slate-700'}`}>{e.name}</span>
                    <span className={`text-[10px] font-black uppercase tracking-widest ${e.is_public !== false ? 'text-emerald-500' : 'text-rose-500'}`}>
                      {e.is_public !== false ? '👁️ Public' : '🔒 Private'}
                    </span>
                  </div>
                </div>
                <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button onClick={() => setEditingEshop(e)} className={`font-bold px-2 py-1 ${dk ? 'text-blue-400 hover:text-blue-300' : 'text-blue-500 hover:text-blue-700'}`}>Upravit</button>
                  <button onClick={() => handleDeleteEshop(e.id, e.name)} className={`font-bold px-2 py-1 ${dk ? 'text-red-500 hover:text-red-400' : 'text-red-400 hover:text-red-600'}`}>Smazat</button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* SEKCE 2: AGREGÁTORY */}
        <div className={`p-6 rounded-xl border shadow-sm ${dk ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
          <h2 className={`font-bold text-lg mb-4 ${dk ? 'text-purple-400' : 'text-purple-600'}`}>2. Zdroje (Agregátory)</h2>
          <div className="flex gap-2 mb-4">
            <input type="text" placeholder="Nový agregátor..." className={inputCls} value={newAggregatorName} onChange={e => setNewAggregatorName(e.target.value)} />
            <button onClick={handleAddAggregator} className="bg-purple-600 hover:bg-purple-700 text-white px-4 rounded font-bold">+</button>
          </div>
          <div className={`max-h-60 overflow-y-auto border rounded p-2 text-sm ${dk ? 'border-slate-700 bg-slate-800' : 'border-slate-200 bg-slate-50'}`}>
            {aggregators.map(a => (
              <div key={a.id} className={`flex justify-between items-center p-2 border-b last:border-0 ${dk ? 'border-slate-700' : 'border-slate-100'}`}>
                <span className={`font-medium ${dk ? 'text-slate-300' : 'text-slate-700'}`}>{a.name}</span>
                <button onClick={() => handleDeleteAggregator(a.id, a.name)} className="text-red-500 font-bold px-2 py-1">Smazat</button>
              </div>
            ))}
          </div>
        </div>
      </div>
{/* OVLADAČ GOLEMA */}
        <div className="mb-8 p-6 bg-slate-900 border border-emerald-500/50 rounded-xl shadow-lg shadow-emerald-900/20">
          <h2 className="text-xl font-bold text-emerald-500 mb-4">🤖 Centrální vypouštění Golema (API / XML)</h2>
          <div className="flex flex-col md:flex-row gap-4 items-end max-w-3xl">
            <div className="flex-1 w-full">
              <label className="block text-xs text-slate-400 mb-1">Cílový E-shop:</label>
              <select className={inputCls} value={golemEshopId} onChange={e => setGolemEshopId(e.target.value)}>
                <option value="">-- Vyber E-shop --</option>
                {eshops.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
            </div>
            <div className="flex-1 w-full">
              <label className="block text-xs text-slate-400 mb-1">Zdroj k vytěžení:</label>
              <select className={inputCls} value={golemAggregator} onChange={e => setGolemAggregator(e.target.value)}>
                <option value="">-- Vyber Agregátor --</option>
                <option value="Heureka">Heureka (XML Feed)</option>
                <option value="Trusted Shops">Trusted Shops (API)</option>
              </select>
            </div>
            <button onClick={testGolema} className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 px-6 rounded-lg transition-colors h-[46px] w-full md:w-auto">
              ⚡ Spustit těžbu
            </button>
          </div>
          {golemStatus && (
            <div className={`mt-4 font-bold ${golemStatus.includes('❌') ? 'text-rose-400' : 'text-emerald-400'}`}>
              {golemStatus}
            </div>
          )}
        </div>

      {/* SEKCE 3: DATOVODY (NOVÁ SEKCE) */}
      <div className={`mb-8 p-6 rounded-xl shadow-lg border ${dk ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
        <h2 className={`font-bold text-xl mb-6 ${dk ? 'text-amber-400' : 'text-amber-600'}`}>⚙️ 3. Datovody (Řízení Golema)</h2>
        
        {/* Formulář pro nový datovod */}
        <div className={`p-4 rounded-lg mb-6 border flex flex-col md:flex-row gap-4 items-end ${dk ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
          <div className="flex-1 w-full">
            <label className={`block text-xs font-bold mb-1 ${dk ? 'text-slate-400' : 'text-slate-500'}`}>E-shop</label>
            <select className={inputCls} value={dsEshopId} onChange={e => setDsEshopId(e.target.value)}>
              <option value="">-- Vyber --</option>
              {eshops.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </div>
          <div className="flex-1 w-full">
            <label className={`block text-xs font-bold mb-1 ${dk ? 'text-slate-400' : 'text-slate-500'}`}>Agregátor</label>
            <select className={inputCls} value={dsAggregator} onChange={e => setDsAggregator(e.target.value)}>
              <option value="">-- Vyber --</option>
              {aggregators.map(a => <option key={a.id} value={a.name}>{a.name}</option>)}
            </select>
          </div>
          <div className="flex-[2] w-full">
            <label className={`block text-xs font-bold mb-1 ${dk ? 'text-slate-400' : 'text-slate-500'}`}>URL Adresa profilu</label>
            <input type="url" placeholder="https://www.trustpilot.com/review/..." className={inputCls} value={dsUrl} onChange={e => setDsUrl(e.target.value)} />
          </div>
          <button onClick={handleAddDataSource} className="bg-amber-600 hover:bg-amber-700 text-white px-6 py-2 rounded font-bold h-[38px] transition-colors whitespace-nowrap">
            + Přidat potrubí
          </button>
        </div>

        {/* Seznam datovodů s přepínači */}
        <div className="space-y-3">
          {dataSources.map(ds => {
            const eshopName = eshops.find(e => e.id === ds.eshop_id)?.name || 'Neznámý e-shop'
            return (
              <div key={ds.id} className={`flex flex-col lg:flex-row items-center justify-between p-4 rounded-lg border ${dk ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-200'}`}>
                
                <div className="flex-1 mb-3 lg:mb-0">
                  <div className="flex items-center gap-2">
                    <span className={`font-black ${dk ? 'text-slate-200' : 'text-slate-800'}`}>{eshopName}</span>
                    <span className={`text-xs px-2 py-0.5 rounded uppercase font-bold ${dk ? 'bg-slate-700 text-slate-300' : 'bg-slate-200 text-slate-600'}`}>{ds.aggregator_name}</span>
                  </div>
                  <div className={`text-xs mt-1 truncate max-w-md ${dk ? 'text-slate-500' : 'text-slate-400'}`} title={ds.source_url}>{ds.source_url}</div>
                </div>

                <div className="flex items-center gap-4">
                  {/* PŘEPÍNAČ AUTO-SYNC */}
                  <label className="flex items-center gap-2 cursor-pointer">
                    <span className={`text-xs font-bold uppercase ${ds.auto_sync ? 'text-emerald-500' : 'text-slate-500'}`}>
                      {ds.auto_sync ? 'Auto Golem' : 'Manuál'}
                    </span>
                    <div 
                      onClick={() => handleToggleAutoSync(ds.id, ds.auto_sync)}
                      className={`w-12 h-6 flex items-center rounded-full p-1 transition-colors ${ds.auto_sync ? 'bg-emerald-500' : 'bg-slate-600'}`}
                    >
                      <div className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${ds.auto_sync ? 'translate-x-6' : 'translate-x-0'}`}></div>
                    </div>
                  </label>
                  
                  {/* TLAČÍTKO BLESK */}
                  <button 
                    onClick={() => handleForceScrape(ds)}
                    className={`flex items-center gap-1 px-3 py-1.5 rounded font-bold text-xs transition-colors shadow-sm ${dk ? 'bg-indigo-900/50 text-indigo-300 hover:bg-indigo-800' : 'bg-indigo-100 text-indigo-700 hover:bg-indigo-200'}`}
                  >
                    ⚡ Vytěžit
                  </button>

                  {/* TLAČÍTKO SMAZAT */}
                  <button onClick={() => handleDeleteDataSource(ds.id)} className="text-red-500 hover:text-red-700 px-2 py-1 font-bold text-lg leading-none" title="Smazat datovod">
                    ×
                  </button>
                </div>
              </div>
            )
          })}
          {dataSources.length === 0 && (
            <div className={`text-center p-6 text-sm italic border-2 border-dashed rounded-lg ${dk ? 'border-slate-700 text-slate-500' : 'border-slate-300 text-slate-400'}`}>
              Zatím tu nejsou žádné datovody. Přidejte první nahoře!
            </div>
          )}
        </div>
      </div>

      {/* SEKCE 4: HACKER MODE (Původní Jason) */}
      <div className={`text-white p-6 rounded-xl shadow-lg border ${dk ? 'bg-slate-950 border-slate-800' : 'bg-slate-800 border-slate-700'}`}>
        <h2 className="font-bold text-xl mb-6 text-emerald-400">🤖 AI Barometr - Kormidlo (Manuální import)</h2>
        
        <div className="grid grid-cols-2 gap-6 mb-6">
          <div>
            <label className="block text-sm font-bold mb-2 text-slate-300">Cílový E-shop:</label>
            <select className={`w-full p-3 rounded border text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 ${dk ? 'bg-slate-900 border-slate-700' : 'bg-slate-700 border-slate-600'}`} value={selectedEshop} onChange={e => setSelectedEshop(e.target.value)}>
              <option value="">-- Vyber --</option>
              {eshops.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-bold mb-2 text-slate-300">Zdroj dat:</label>
            <select className={`w-full p-3 rounded border text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 ${dk ? 'bg-slate-900 border-slate-700' : 'bg-slate-700 border-slate-600'}`} value={selectedAggregator} onChange={e => setSelectedAggregator(e.target.value)}>
              <option value="">-- Vyber --</option>
              {aggregators.map(a => <option key={a.id} value={a.name}>{a.name}</option>)}
            </select>
          </div>
        </div>

        {/* --- NAŠE NOVÉ TLAČÍTKO --- */}
        <div className="mb-6">
          <button 
            onClick={handlePublishView}
            className={`w-full py-2 px-4 border rounded-lg font-bold transition-colors flex justify-center items-center gap-2 ${dk ? 'bg-indigo-900/40 border-indigo-700 text-indigo-300 hover:bg-indigo-800' : 'bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100'}`}
          >
            <span>💾</span> Publikovat tento výběr jako veřejný Dashboard
          </button>
        </div>
        {/* -------------------------- */}

        <div className="mb-6">
          <label className="block text-sm font-bold mb-2 text-slate-300">URL adresa zdroje (odkaz na recenze):</label>
          <input className={`w-full p-3 rounded border text-emerald-200 focus:border-emerald-400 focus:outline-none ${dk ? 'bg-slate-900 border-slate-700' : 'bg-slate-700 border-slate-600'}`} type="url" placeholder="https://obchody.heureka.cz/..." value={sourceUrl} onChange={e => setSourceUrl(e.target.value)} />
        </div>

        <div className="mb-6 p-4 border border-emerald-500/30 rounded-lg bg-slate-900/80">
          <label className="block text-sm font-bold mb-2 text-emerald-300 flex justify-between">
            <span>1. Nástroj: Syrový text zkopírovaný z webu</span>
          </label>
          <textarea className={`w-full p-3 rounded border text-slate-300 h-24 text-sm mb-3 focus:outline-none focus:ring-2 focus:ring-emerald-500 ${dk ? 'bg-slate-900 border-slate-700' : 'bg-slate-800 border-slate-600'}`} placeholder="Zde vlož zkopírovaný text recenzí..." value={rawText} onChange={e => setRawText(e.target.value)} />
          <button onClick={handleAutoConvert} className="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded font-bold w-full transition-colors">✨ Magicky převést na čistý JSON</button>
        </div>

        <label className="block text-sm font-bold mb-2 text-slate-300">2. Výsledný JSON (připraveno k uložení):</label>
        <textarea className={`w-full p-4 rounded border text-emerald-200 h-48 font-mono text-xs mb-6 focus:outline-none focus:ring-2 focus:ring-emerald-500 ${dk ? 'bg-slate-900 border-slate-700' : 'bg-slate-800 border-slate-600'}`} value={jsonInput} onChange={e => setJsonInput(e.target.value)} />

        <button onClick={handleProcess} className="bg-blue-600 hover:bg-blue-500 text-white px-6 py-4 rounded-lg font-black text-lg w-full transition-colors shadow-lg">Uložit skóre do Barometru</button>
        
        {status && (
          <div className={`mt-6 p-4 rounded text-center font-bold border ${status.includes('❌') || status.includes('⚠️') ? 'bg-red-900/50 text-red-300 border-red-700' : 'bg-emerald-900/50 text-emerald-300 border-emerald-700'}`}>
            {status}
          </div>
        )}
      </div>

      {/* SEKCE 5: BUILDER SROVNÁVACÍCH DASHBOARDŮ (TIER 4) */}
      <div className={`mt-8 p-6 rounded-xl shadow-lg border ${dk ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
        <h2 className={`font-bold text-xl mb-6 ${dk ? 'text-indigo-400' : 'text-indigo-600'}`}>🏗️ 5. Továrna na Srovnávací Dashboardy (Tier 4)</h2>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
          <div>
            <label className={`block text-xs font-bold mb-2 ${dk ? 'text-slate-400' : 'text-slate-500'}`}>Hlavní nadpis stránky</label>
            <input type="text" placeholder="Např. Srovnání Fotolabů 2026" className={inputCls} value={multiTitle} onChange={e => setMultiTitle(e.target.value)} />
          </div>
          <div>
            <label className={`block text-xs font-bold mb-2 ${dk ? 'text-slate-400' : 'text-slate-500'}`}>URL Adresa (Slug)</label>
            <div className="flex items-center">
              <span className={`px-3 py-2 text-sm border border-r-0 rounded-l ${dk ? 'bg-slate-800 border-slate-600 text-slate-500' : 'bg-slate-100 border-slate-200 text-slate-500'}`}>/d/</span>
              <input type="text" placeholder="srovnani-fotolabu" className={`${inputCls} rounded-l-none`} value={multiSlug} onChange={e => setMultiSlug(e.target.value)} />
            </div>
          </div>
        </div>

        {/* NÁKUPNÍ KOŠÍK E-SHOPŮ */}
        <div className={`p-4 rounded-lg mb-6 border ${dk ? 'bg-slate-800/50 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
          <h3 className={`text-sm font-bold mb-4 ${dk ? 'text-slate-300' : 'text-slate-700'}`}>🛒 Přidat e-shopy do mřížky</h3>
          <div className="flex flex-col md:flex-row gap-4 items-end mb-4">
            <div className="flex-1 w-full">
              <select className={inputCls} value={multiEshop} onChange={e => setMultiEshop(e.target.value)}>
                <option value="">-- Vyber E-shop --</option>
                {eshops.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
            </div>
            <div className="flex-1 w-full">
              <select className={inputCls} value={multiSource} onChange={e => setMultiSource(e.target.value)}>
                <option value="">-- Vyber Zdroj --</option>
                {aggregators.map(a => <option key={a.id} value={a.name}>{a.name}</option>)}
              </select>
            </div>
            <button onClick={handleAddMultiItem} className="bg-slate-700 hover:bg-slate-600 text-white px-6 py-2 rounded font-bold h-[38px] transition-colors whitespace-nowrap">
              + Přidat do výběru
            </button>
          </div>

          {/* Výpis vybraných e-shopů */}
          <div className="space-y-2">
            {multiItems.map((item, idx) => (
              <div key={idx} className={`flex justify-between items-center p-2 rounded border ${dk ? 'bg-slate-800 border-slate-600' : 'bg-white border-slate-200'}`}>
                <div className="flex items-center gap-2">
                  <span className={`font-bold ${dk ? 'text-slate-200' : 'text-slate-700'}`}>{item.name}</span>
                  <span className={`text-[10px] px-2 py-0.5 rounded uppercase font-bold ${dk ? 'bg-slate-700 text-slate-400' : 'bg-slate-100 text-slate-500'}`}>{item.source}</span>
                </div>
                <button onClick={() => setMultiItems(multiItems.filter((_, i) => i !== idx))} className="text-rose-500 hover:text-rose-400 font-bold px-2">×</button>
              </div>
            ))}
            {multiItems.length === 0 && (
              <div className={`text-center py-4 text-xs italic ${dk ? 'text-slate-500' : 'text-slate-400'}`}>Zatím jste nevybrali žádný e-shop.</div>
            )}
          </div>
        </div>

        <button onClick={handlePublishMulti} className="w-full bg-indigo-600 hover:bg-indigo-500 text-white px-6 py-3 rounded-xl font-black text-lg transition-colors shadow-lg">
          🚀 Publikovat Srovnávací Dashboard
        </button>
      </div>

      {/* SEKCE 6: SPRÁVA VEŘEJNÝCH DASHBOARDŮ */}
      <div className={`mt-8 p-6 rounded-xl shadow-lg border ${dk ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
        <h2 className={`font-bold text-xl mb-6 ${dk ? 'text-blue-400' : 'text-blue-600'}`}>🌐 6. Správa veřejných Dashboardů</h2>

        <div className="space-y-3">
          {dashboards.map(dash => {
            const eshopName = eshops.find(e => e.id === dash.config?.eshop_id)?.name || 'Neznámý e-shop';
            const isTier3 = !!dash.profile_id; // Zda má vlastníka (Tier 3)

            return (
              <div key={dash.id} className={`flex flex-col lg:flex-row items-center justify-between p-4 rounded-lg border ${dk ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
                
                <div className="flex-1 mb-3 lg:mb-0">
                  <div className="flex items-center gap-3 mb-1">
                    <a href={`/d/${dash.slug}`} target="_blank" rel="noopener noreferrer" className={`font-black text-lg hover:underline ${dk ? 'text-indigo-400' : 'text-indigo-600'}`}>
                      /d/{dash.slug}
                    </a>
                    {isTier3 ? (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-amber-900/50 text-amber-400 font-bold uppercase border border-amber-700/50">👑 Tier 3 Klient</span>
                    ) : (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-slate-700 text-slate-300 font-bold uppercase border border-slate-600">🛠️ Admin</span>
                    )}
                  </div>
                  <div className={`text-sm flex items-center gap-2 ${dk ? 'text-slate-400' : 'text-slate-500'}`}>
                    <span>🏪 {eshopName}</span>
                    <span>•</span>
                    <span>📊 {dash.config?.source}</span>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  {/* Přepínač viditelnosti */}
                  <label className="flex items-center gap-2 cursor-pointer">
                    <span className={`text-xs font-bold uppercase ${dash.is_published ? 'text-emerald-500' : 'text-slate-500'}`}>
                      {dash.is_published ? '🟢 Public' : '🔴 Skryto'}
                    </span>
                    <div 
                      onClick={() => handleTogglePublish(dash.id, dash.is_published)}
                      className={`w-12 h-6 flex items-center rounded-full p-1 transition-colors ${dash.is_published ? 'bg-emerald-500' : 'bg-slate-600'}`}
                    >
                      <div className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${dash.is_published ? 'translate-x-6' : 'translate-x-0'}`}></div>
                    </div>
                  </label>

                  {/* Tlačítko Smazat */}
                  <button 
                    onClick={() => handleDeleteDashboard(dash.id, dash.profile_id, dash.slug)} 
                    className="text-red-500 hover:text-red-700 px-3 py-1 font-bold text-lg leading-none border border-transparent hover:border-red-900 rounded transition-colors" 
                    title="Smazat dashboard"
                  >
                    ×
                  </button>
                </div>
              </div>
            )
          })}
          
          {dashboards.length === 0 && (
            <div className={`text-center p-6 text-sm italic border-2 border-dashed rounded-lg ${dk ? 'border-slate-700 text-slate-500' : 'border-slate-300 text-slate-400'}`}>
              Zatím nebyly vytvořeny žádné dashboardy.
            </div>
          )}
        </div>
      </div>

      {/* DANGER ZONE */}
      <div className={`mt-12 p-6 border-2 rounded-xl flex justify-between items-center ${dk ? 'border-red-900 bg-red-950/30' : 'border-red-200 bg-red-50'}`}>
        <div>
          <h3 className={`font-black text-lg ${dk ? 'text-red-400' : 'text-red-800'}`}>⚠️ Nebezpečná zóna (Hard Reset)</h3>
          <p className={`text-sm mt-1 ${dk ? 'text-red-500' : 'text-red-600'}`}>Kompletně promaže všechny e-shopy a hodnocení (ID od nuly). Nastavení agregátorů zůstane zachováno.</p>
        </div>
        <button onClick={handleHardReset} className="bg-red-600 hover:bg-red-700 text-white px-6 py-3 rounded-lg font-black shadow-lg transition-colors flex items-center gap-2 whitespace-nowrap ml-4">
          ☢️ Vyčistit databázi
        </button>
      </div>
    </div>
    </div>
  )
}
