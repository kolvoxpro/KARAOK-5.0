export interface YouTubeKaraokeVideo {
  id: string;
  youtubeId: string;
  title: string;
  artist: string;
  channel: string;
  duration: number; // in seconds
  durationFormatted: string;
  thumbnail: string;
  lyricsSnippet: string;
}

// Curated verified catalog of 20 real, embeddable YouTube Karaoke videos
// Every ID below was verified via YouTube oEmbed (HTTP 200), thumbnail (HTTP 200) and nocookie embed check.
const VERIFIED_YOUTUBE_TRACKS: YouTubeKaraokeVideo[] = [
  {
    id: 'yt-tfhwXKd1W_o',
    youtubeId: 'tfhwXKd1W_o',
    title: 'Evidências',
    artist: 'Chitãozinho & Xororó',
    channel: 'Singer! Karaokê',
    duration: 298,
    durationFormatted: '4:58',
    thumbnail: 'https://i.ytimg.com/vi/tfhwXKd1W_o/hqdefault.jpg',
    lyricsSnippet: 'E nessa loucura de dizer que não te quero...'
  },
  {
    id: 'yt-qbCUViw6-5I',
    youtubeId: 'qbCUViw6-5I',
    title: 'Cheia de Manias',
    artist: 'Raça Negra',
    channel: 'Singer! Karaokê',
    duration: 215,
    durationFormatted: '3:35',
    thumbnail: 'https://i.ytimg.com/vi/qbCUViw6-5I/hqdefault.jpg',
    lyricsSnippet: 'Cheia de manias, toda dengosa, menina bonita sabe que é gostosa...'
  },
  {
    id: 'yt-oPEsF8Rj0w8',
    youtubeId: 'oPEsF8Rj0w8',
    title: 'Tempo Perdido',
    artist: 'Legião Urbana',
    channel: 'Singer! Karaokê',
    duration: 301,
    durationFormatted: '5:01',
    thumbnail: 'https://i.ytimg.com/vi/oPEsF8Rj0w8/hqdefault.jpg',
    lyricsSnippet: 'Todos os dias quando acordo, não tenho mais o tempo que passou...'
  },
  {
    id: 'yt-HycjqQvu7pM',
    youtubeId: 'HycjqQvu7pM',
    title: 'Pais e Filhos',
    artist: 'Legião Urbana',
    channel: 'Singer! Karaokê',
    duration: 308,
    durationFormatted: '5:08',
    thumbnail: 'https://i.ytimg.com/vi/HycjqQvu7pM/hqdefault.jpg',
    lyricsSnippet: 'É preciso amar as pessoas como se não houvesse amanhã...'
  },
  {
    id: 'yt-HSN_Xb-Bp2w',
    youtubeId: 'HSN_Xb-Bp2w',
    title: 'Deixa Acontecer',
    artist: 'Grupo Revelação',
    channel: 'KbooréOkê',
    duration: 235,
    durationFormatted: '3:55',
    thumbnail: 'https://i.ytimg.com/vi/HSN_Xb-Bp2w/hqdefault.jpg',
    lyricsSnippet: 'Deixa acontecer naturalmente, eu não quero ver você chorar...'
  },
  {
    id: 'yt-SYueZGOWR2U',
    youtubeId: 'SYueZGOWR2U',
    title: 'Tá Escrito',
    artist: 'Grupo Revelação',
    channel: 'Aerofox Karaokê',
    duration: 210,
    durationFormatted: '3:30',
    thumbnail: 'https://i.ytimg.com/vi/SYueZGOWR2U/hqdefault.jpg',
    lyricsSnippet: 'Quem cultiva a semente do amor segue em frente e não se apavora...'
  },
  {
    id: 'yt-ud7wdN3RMXw',
    youtubeId: 'ud7wdN3RMXw',
    title: 'Dormi na Praça',
    artist: 'Bruno & Marrone',
    channel: 'Singer! Karaokê',
    duration: 185,
    durationFormatted: '3:05',
    thumbnail: 'https://i.ytimg.com/vi/ud7wdN3RMXw/hqdefault.jpg',
    lyricsSnippet: 'Seu guarda, eu não sou vagabundo, eu não sou delinquente...'
  },
  {
    id: 'yt-SHT33jxUHsE',
    youtubeId: 'SHT33jxUHsE',
    title: 'Boate Azul',
    artist: 'Bruno & Marrone',
    channel: 'Singer! Karaokê',
    duration: 212,
    durationFormatted: '3:32',
    thumbnail: 'https://i.ytimg.com/vi/SHT33jxUHsE/hqdefault.jpg',
    lyricsSnippet: 'Doente de amor procurei remédio na vida noturna...'
  },
  {
    id: 'yt-0qpY-Rk8mbQ',
    youtubeId: '0qpY-Rk8mbQ',
    title: 'Infiel',
    artist: 'Marília Mendonça',
    channel: 'Karaokê no Tom',
    duration: 202,
    durationFormatted: '3:22',
    thumbnail: 'https://i.ytimg.com/vi/0qpY-Rk8mbQ/hqdefault.jpg',
    lyricsSnippet: 'Isso não é amor, você não ama ninguém...'
  },
  {
    id: 'yt-ykNtAiyEyVQ',
    youtubeId: 'ykNtAiyEyVQ',
    title: 'Anna Júlia',
    artist: 'Los Hermanos',
    channel: 'Filtr Music Brasil',
    duration: 215,
    durationFormatted: '3:35',
    thumbnail: 'https://i.ytimg.com/vi/ykNtAiyEyVQ/hqdefault.jpg',
    lyricsSnippet: 'Quem te vê passar assim por mim não sabe o que é sofrer...'
  },
  {
    id: 'yt-eQELCVcXc9k',
    youtubeId: 'eQELCVcXc9k',
    title: 'Meu Erro',
    artist: 'Os Paralamas do Sucesso',
    channel: 'Toca o Som Karaokê',
    duration: 210,
    durationFormatted: '3:30',
    thumbnail: 'https://i.ytimg.com/vi/eQELCVcXc9k/hqdefault.jpg',
    lyricsSnippet: 'Eu quis dizer você não quis escutar, agora não peça...'
  },
  {
    id: 'yt-7k1PA2ygJ8o',
    youtubeId: '7k1PA2ygJ8o',
    title: 'Como Nossos Pais',
    artist: 'Elis Regina',
    channel: 'No Seu Tom',
    duration: 278,
    durationFormatted: '4:38',
    thumbnail: 'https://i.ytimg.com/vi/7k1PA2ygJ8o/hqdefault.jpg',
    lyricsSnippet: 'Não quero lhe falar, meu grande amor, das coisas que aprendi...'
  },
  {
    id: 'yt-gktA6xDOnx0',
    youtubeId: 'gktA6xDOnx0',
    title: 'Sozinho',
    artist: 'Caetano Veloso',
    channel: 'Sua Voz e Violão',
    duration: 192,
    durationFormatted: '3:12',
    thumbnail: 'https://i.ytimg.com/vi/gktA6xDOnx0/hqdefault.jpg',
    lyricsSnippet: 'Às vezes no silêncio da noite eu fico imaginando nós dois...'
  },
  {
    id: 'yt-nMlqjcB-UlE',
    youtubeId: 'nMlqjcB-UlE',
    title: 'Pescador de Ilusões',
    artist: 'O Rappa',
    channel: "Let's Sing Karaoke",
    duration: 268,
    durationFormatted: '4:28',
    thumbnail: 'https://i.ytimg.com/vi/nMlqjcB-UlE/hqdefault.jpg',
    lyricsSnippet: 'Valeu a pena, eh, eh! Valeu a pena, eh, eh!...'
  },
  {
    id: 'yt-CbKlYe6nszw',
    youtubeId: 'CbKlYe6nszw',
    title: 'Trem das Onze',
    artist: 'Adoniran Barbosa',
    channel: 'DOM Produções e Eventos',
    duration: 184,
    durationFormatted: '3:04',
    thumbnail: 'https://i.ytimg.com/vi/CbKlYe6nszw/hqdefault.jpg',
    lyricsSnippet: 'Não posso ficar nem mais um minuto com você...'
  },
  {
    id: 'yt-BDqBqXZqPmc',
    youtubeId: 'BDqBqXZqPmc',
    title: 'Menina Veneno',
    artist: 'Ritchie',
    channel: 'Singer! Karaokê',
    duration: 268,
    durationFormatted: '4:28',
    thumbnail: 'https://i.ytimg.com/vi/BDqBqXZqPmc/hqdefault.jpg',
    lyricsSnippet: 'Meia-noite no meu quarto ela vai subir...'
  },
  {
    id: 'yt-jlvxQJfdYLI',
    youtubeId: 'jlvxQJfdYLI',
    title: 'Fogo e Paixão',
    artist: 'Wando',
    channel: 'Clubinho do Karaokê',
    duration: 215,
    durationFormatted: '3:35',
    thumbnail: 'https://i.ytimg.com/vi/jlvxQJfdYLI/hqdefault.jpg',
    lyricsSnippet: 'Você é luz, é raio, estrela e luar...'
  },
  {
    id: 'yt-ULU0Nbk_u1w',
    youtubeId: 'ULU0Nbk_u1w',
    title: 'Garçom',
    artist: 'Reginaldo Rossi',
    channel: 'Sfalsin Produções Karaokê',
    duration: 232,
    durationFormatted: '3:52',
    thumbnail: 'https://i.ytimg.com/vi/ULU0Nbk_u1w/hqdefault.jpg',
    lyricsSnippet: 'Garçom, aqui nessa mesa de bar você já cansou de escutar...'
  },
  {
    id: 'yt-dfLau1uzDVw',
    youtubeId: 'dfLau1uzDVw',
    title: 'É o Amor',
    artist: 'Zezé Di Camargo & Luciano',
    channel: 'Sfalsin Produções Karaokê',
    duration: 220,
    durationFormatted: '3:40',
    thumbnail: 'https://i.ytimg.com/vi/dfLau1uzDVw/hqdefault.jpg',
    lyricsSnippet: 'Eu não vou negar que sou louco por você...'
  },
  {
    id: 'yt-TrHy-kPp4zI',
    youtubeId: 'TrHy-kPp4zI',
    title: 'Fico Assim Sem Você',
    artist: 'Claudinho & Buchecha',
    channel: 'PARTY TYME KARAOKE em português',
    duration: 222,
    durationFormatted: '3:42',
    thumbnail: 'https://i.ytimg.com/vi/TrHy-kPp4zI/hqdefault.jpg',
    lyricsSnippet: 'Avião sem asa, fogueira sem brasa, sou eu assim sem você...'
  }
];

function parseDurationToSeconds(str: string): number {
  if (!str) return 210;
  const parts = str.split(':').map(Number);
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  } else if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return 210;
}

function cleanTitleAndArtist(rawTitle: string, channel: string): { title: string; artist: string } {
  let title = rawTitle;
  let artist = channel;

  // Clean tags like (Karaokê), [Karaokê Oficial], (Playback), etc.
  const cleaned = rawTitle
    .replace(/\s*[\(\[](Karaok[eê]|Playback|Oficial|Instrumental|Cover|Letra|Lyrics|HD|Full HD).*?[\)\]]/gi, '')
    .trim();

  if (cleaned.includes(' - ')) {
    const parts = cleaned.split(' - ');
    // Heuristic: usually First part is artist or title
    artist = parts[0].trim();
    title = parts.slice(1).join(' - ').trim();
  } else if (cleaned.includes(' – ')) {
    const parts = cleaned.split(' – ');
    artist = parts[0].trim();
    title = parts.slice(1).join(' – ').trim();
  } else {
    title = cleaned;
    artist = channel.replace(/Karaok[eê].*/i, '').trim() || 'Artista';
  }

  return { title: title || rawTitle, artist: artist || channel };
}

export async function searchYouTubeKaraoke(query: string): Promise<YouTubeKaraokeVideo[]> {
  const cleanQuery = (query || '').trim();
  if (!cleanQuery || /^(karaok[eê]|karaok[eê]\s+playback|sugest[oõ]es)$/i.test(cleanQuery)) {
    return VERIFIED_YOUTUBE_TRACKS;
  }

  const searchQuery = cleanQuery.toLowerCase().includes('karaoke') || cleanQuery.toLowerCase().includes('karaokê')
    ? cleanQuery
    : `${cleanQuery} karaoke playback`;

  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
        'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
        'Cache-Control': 'no-cache'
      }
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      const html = await res.text();
      const idx = html.indexOf('ytInitialData');
      if (idx !== -1) {
        const start = html.indexOf('{', idx);
        if (start !== -1) {
          let depth = 0;
          let end = -1;
          for (let i = start; i < html.length; i++) {
            if (html[i] === '{') depth++;
            else if (html[i] === '}') {
              depth--;
              if (depth === 0) {
                end = i + 1;
                break;
              }
            }
          }

          if (end > start) {
            try {
              const jsonStr = html.substring(start, end);
              const data = JSON.parse(jsonStr);
              const sectionList = data.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];

              const results: YouTubeKaraokeVideo[] = [];

              for (const section of sectionList) {
                const items = section.itemSectionRenderer?.contents || [];
                for (const item of items) {
                  if (item.videoRenderer) {
                    const v = item.videoRenderer;
                    const videoId = v.videoId;
                    if (!videoId) continue;

                    const rawTitle = v.title?.runs?.map((r: any) => r.text).join('') || v.title?.simpleText || 'Karaokê';
                    const channel = v.ownerText?.runs?.map((r: any) => r.text).join('') || 'Canal de Karaokê';
                    const durationFormatted = v.lengthText?.simpleText || '3:45';
                    const duration = parseDurationToSeconds(durationFormatted);
                    const thumbnail = v.thumbnail?.thumbnails?.[v.thumbnail.thumbnails.length - 1]?.url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

                    const { title, artist } = cleanTitleAndArtist(rawTitle, channel);

                    results.push({
                      id: `yt-${videoId}`,
                      youtubeId: videoId,
                      title,
                      artist,
                      channel,
                      duration,
                      durationFormatted,
                      thumbnail,
                      lyricsSnippet: `Vídeo oficial com playback e letra sincronizada (${channel})`
                    });

                    if (results.length >= 24) break;
                  }
                }
                if (results.length >= 24) break;
              }

              if (results.length > 0) {
                return results;
              }
            } catch {
              // Ignore JSON parse errors from partial YouTube responses and fallback cleanly
            }
          }
        }
      }
    }
  } catch {
    // Fallback to verified catalog cleanly if YouTube network fetch fails
  }

  // Filter verified tracks
  const q = cleanQuery.toLowerCase();
  const matched = VERIFIED_YOUTUBE_TRACKS.filter(
    (t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q)
  );

  return matched.length > 0 ? matched : VERIFIED_YOUTUBE_TRACKS;
}
