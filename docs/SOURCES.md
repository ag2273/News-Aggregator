# Sources

## Live sources (as of 2026-11-29)

The source list is data, in `apps/server/src/types.ts`; that file is the authority and
this table is a copy of it. 29 sources: 6 direct RSS, 23 through Google News.

- **Every (min)** is the source's own polling interval, chosen from its measured
  volume. The refresh ticker runs every 10 minutes and skips a source until its
  interval is due.
- **May flag breaking**: only these sources can produce a breaking push. A new source
  starts at "no" and is enabled only after its titles pass the same 85% hand-labelled
  precision gate (ADR 0005).
- Al Jazeera (`www.aljazeera.net`) is fetched through the Cloudflare Worker relay,
  because the production host's network cannot reach it (`fetchRelay.ts`).
- Youm7's own SectionRss answers 200 with an empty channel, so it is read through
  Google News.

| id | Name | Arabic name | Country | Fetch | Every (min) | May flag breaking |
|---|---|---|---|---|---|---|
| `youm7` | Youm7 | اليوم السابع | EG | Google News | 10 | yes |
| `aljazeera` | Al Jazeera Arabic | الجزيرة | QA | direct RSS | 10 | yes |
| `bbc-arabic` | BBC Arabic | بي بي سي عربي | GB | direct RSS | 10 | yes |
| `cnn-arabic` | CNN Arabic | سي إن إن عربي | AE | direct RSS | 10 | yes |
| `skynews-arabia` | Sky News Arabia | سكاي نيوز عربية | AE | direct RSS | 10 | yes |
| `rt-arabic` | RT Arabic | آر تي عربي | RU | direct RSS | 10 | yes |
| `alarabiya` | Al Arabiya | العربية | AE | Google News | 10 | yes |
| `ahram` | Al-Ahram | الأهرام | EG | Google News | 10 | yes |
| `almasry` | Al-Masry Al-Youm | المصري اليوم | EG | Google News | 10 | yes |
| `masrawy` | Masrawy | مصراوي | EG | Google News | 10 | yes |
| `asharqalawsat` | Asharq Al-Awsat | الشرق الأوسط | SA | Google News | 10 | no |
| `alkhaleej` | Al Khaleej | الخليج | AE | Google News | 10 | yes |
| `alnahar` | Al Nahar | النهار | EG | Google News | 30 | no |
| `okaz` | Okaz | عكاظ | SA | Google News | 30 | no |
| `alshorouk` | Al Shorouk | الشروق | EG | Google News | 10 | no |
| `aldostor` | Al Dostor | الدستور | EG | Google News | 10 | no |
| `elwatannews` | El Watan News | الوطن نيوز | EG | Google News | 10 | no |
| `tech-wd` | Tech Without Borders | التقنية بلا حدود | SA | Google News | 30 | no |
| `hashtagarabi` | Hashtag Arabi | هاشتاق عربي | SA | Google News | 30 | no |
| `arabhardware` | Arab Hardware | عرب هاردوير | SA | Google News | 30 | no |
| `arabgamerz` | Arab Gamerz | عرب جيمرز | SA | Google News | 60 | no |
| `aitnews` | AIT News | البوابة العربية للأخبار التقنية | AE | Google News | 60 | no |
| `alghad` | Al Ghad | الغد | JO | Google News | 10 | no |
| `elbalad` | Sada El Balad | صدى البلد | EG | Google News | 10 | no |
| `al-madina` | Al Madina | المدينة | SA | Google News | 30 | no |
| `aleqt` | Al Eqtisadiah | الاقتصادية | SA | Google News | 30 | no |
| `asharqbusiness` | Asharq Business | الشرق بلومبرغ | SA | Google News | 30 | no |
| `euronews-ar` | Euronews Arabic | يورونيوز عربي | FR | direct RSS | 30 | no |
| `cnbcarabia` | CNBC Arabia | CNBC عربية | AE | Google News | 30 | no |

Adding a source is one object in `types.ts` plus a row here. Check a feed's health by
article count, not HTTP status (ADR 0001).

## Original source survey

The list below is the survey of Arabic outlets made when the project started (live
RSS checks in 2026). It records which outlets can be fetched and how. It is not the
list of sources in use; that is the table above.

### How to fetch

- **Direct RSS** (tested, works): the outlet publishes a ready XML feed.
- **Google News RSS** (tested, works): for any outlet without a direct RSS, or one
  that blocks servers. Pattern:
  `https://news.google.com/rss/search?q=site:DOMAIN&hl=ar&gl=EG&ceid=EG:ar`
  (tested on alarabiya.net, aawsat.com, okaz.com.sa, ahram.org.eg and kooora.com; all
  returned a valid feed).
- Note: some sites block server requests (curl) with a 403 or a timeout; Google News
  RSS is the fallback for them.

### News channels (direct RSS ✅)

- Al Jazeera Arabic (الجزيرة) — https://www.aljazeera.net/aljazeerarss
- Al Jazeera English — https://www.aljazeera.com/xml/rss/all.xml
- BBC Arabic (بي بي سي عربي) — https://feeds.bbci.co.uk/arabic/rss.xml
- CNN Arabic (سي إن إن عربي) — https://arabic.cnn.com/rss
- France 24 Arabic (فرانس 24) — https://www.france24.com/ar/rss
- DW Arabic (دويتشه فيله) — https://rss.dw.com/rdf/rss-ar-all
- Alhurra (الحرة) — https://www.alhurra.com/rss
- Sky News Arabia (سكاي نيوز عربية) — https://www.skynewsarabia.com/rss
- RT Arabic (آر تي عربي) — https://www.rtarabic.com/rss

### TV channels and sites (Google News RSS)

- Al Arabiya (العربية) — `site:alarabiya.net`
- Al Hadath (الحدث) — alhadath.net
- Euronews Arabic (يورونيوز عربي) — arabic.euronews.com
- Al Jazeera Mubasher, Al Arabiya Al Hadath

### Saudi newspapers (Google News RSS, `site:`)

- Asharq Al-Awsat (الشرق الأوسط) — aawsat.com
- Okaz (عكاظ) — okaz.com.sa
- Al Riyadh (الرياض) — alriyadh.com
- Al Madina (المدينة) — al-madina.com
- Al Watan Saudi (الوطن السعودية) — alwatan.com.sa
- Sabq (سبق) — sabq.org
- Al Yaum (اليوم) — alyaum.com
- Al Eqtisadiah (الاقتصادية) — aleqt.com

### Egyptian newspapers

Direct RSS ✅: Youm7 (اليوم السابع) — https://www.youm7.com/rss/SectionRss?SectionID=1
(later found to return an empty channel; see above).

Google News RSS (`site:`):

- Al-Ahram (الأهرام) — ahram.org.eg
- Al-Masry Al-Youm (المصري اليوم) — almasryalyoum.com
- El Watan (الوطن المصرية) — elwatannews.com
- Al Shorouk (الشروق) — shorouknews.com
- Al Dostor (الدستور) — dostor.org
- Veto (فيتو) — vetogate.com
- Masrawy (مصراوي) — masrawy.com

### Gulf newspapers (Google News RSS)

- Emarat Al Youm (الإمارات اليوم) — emaratalyoum.com
- Al Bayan (البيان) — albayan.ae
- Al Khaleej (الخليج) — alkhaleej.ae
- Al Ittihad (الاتحاد) — alittihad.ae
- Al Qabas, Kuwait (القبس) — alqabas.com
- Al Rai, Kuwait (الرأي) — alraimedia.com
- Al Anba, Kuwait (الأنباء) — alanba.com.kw
- Al Jarida, Kuwait (الجريدة) — aljarida.com
- Al Ayam, Bahrain (الأيام) — alayam.com
- Al Arab, Qatar (العرب) — alarab.qa

### Regional and independent sites

Direct RSS ✅: An-Nahar, Lebanon (النهار) — https://www.annahar.com/rss

Google News RSS (`site:`):

- Al-Araby Al-Jadeed (العربي الجديد) — alaraby.co.uk
- Al-Quds Al-Arabi (القدس العربي) — alquds.co.uk
- Arabi21 (عربي21) — arabi21.com
- Al Mayadeen (الميادين) — almayadeen.net
- Al Manar (المنار) — almanar.com.lb
- Al Akhbar, Lebanon (الأخبار) — al-akhbar.com

### Magazines and lifestyle (Google News RSS)

- Sayidaty (سيدتي) — sayidaty.net
- Hia (هي) — hiamag.com
- Laha (لها) — lahamag.com
- Layalina (ليالينا) — layalina.com
- Al Bawaba (البوابة) — albawaba.com

### Sport (Google News RSS)

- Kooora (كووورة) — kooora.com
- FilGoal (في الجول) — filgoal.com
- Goal Arabic (جول عربي) — goal.com/ar

Football data itself (fixtures, scores, tables) comes from scraping Yallakora and
FilGoal, with ESPN as the fallback; see `apps/server/src/football.ts`.

### Economy and business (Google News RSS)

- Argaam (أرقام) — argaam.com
- Mubasher (مباشر) — mubasher.info
- CNBC Arabia (CNBC عربية) — cnbcarabia.com

### Technology

Direct RSS ✅:

- AIT News (البوابة العربية للأخبار التقنية) — https://aitnews.com/feed
- Unlimit Tech (التقنية بلا حدود) — https://www.unlimit-tech.com/feed

Google News RSS: Tech World (عالم التقنية) — tech-wd.com

### Social media

- YouTube ✅ free: an RSS feed per channel —
  `https://www.youtube.com/feeds/videos.xml?channel_id=CHANNEL_ID` (tested, works).
- Twitter/X ❌: the API is paid (~$100+/month); the Nitter alternative is unstable. Not
  reliable.
- Facebook ❌: no open RSS or API for page posts.
- Instagram ❌: no open API.
- Telegram ⚠️: no official RSS; possible through unofficial bots or bridges.

### Survey summary

- Direct sources (raw RSS): about 12 tested and working.
- Everything else (newspapers, magazines, sport, economy): Google News RSS with
  `site:` — free, legitimate and covers all of them.
- Social media: only YouTube is free and reliable; Twitter needs a paid API, and
  Facebook and Instagram are not available.
