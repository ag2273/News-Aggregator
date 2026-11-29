# Visual Direction & Design Specification

> **Historical design brief.** This is the original visual brief the app was first
> styled from. It is superseded by the **approved design preview files** wherever they
> differ (standing rule 1 in [`PROJECT-STATUS.md`](PROJECT-STATUS.md)). Some of what it
> asks for was later dropped on purpose: the made-up engagement numbers (825 likes, 200
> comments, 900 views, "10k liked") break the "no fabricated numbers" rule, so the app
> has no comment or view counts; real emoji reactions took the place of likes. The
> reader it describes
> now exists in a different form (server-side extraction, see `docs/SPEC.md`).

> **Strict visual direction for the news app (React Native / Expo).**
> A literal, detailed match of the attached reference screens (`1000164105.jpg` and
> `1000164106.jpg`).
> Written for the UI developer (Bolt) to implement directly, pixel-close, with
> ready-made React Native styles.

---

## 1. Literal breakdown of the reference screens

### A) Screen one: the home screen (`1000164105.jpg`)

1. **Background**:
   - Not a flat colour but a **soft vertical linear gradient**.
   - Top: a very soft light sage/mint green (`#E4EFE7` to `#D2E5D8`).
   - Middle: a calm, bright pastel green (`#EAF3ED`).
   - Bottom: a medium sage green that gives depth behind the floating dock
     (`#95BEA4` to `#85B295`).
2. **Status bar and header**:
   - Far right (RTL): the date in thin light grey, `May, 10 2025` (13px, `#64748B`), and
     directly under it the bold main title «رئيس التحرير» (26px, `Cairo_800ExtraBold`,
     `#0F172A`).
   - Far left: two floating white round buttons (`width: 44, height: 44,
     borderRadius: 22`, background `#FFFFFF` with a light soft shadow
     `shadowOpacity: 0.06, elevation: 2`): the first for search 🔍, the second for
     notifications 🔔.
3. **Category filter pills**:
   - A horizontally scrolling row.
   - Active pill: solid dark black background (`#000000` or `#0F172A`), bold white text
     (`#FFFFFF`, 13px, `paddingHorizontal: 20, paddingVertical: 10`,
     `borderRadius: 20`).
   - Inactive pills: pure white or slightly translucent floating background with no
     outer border (`backgroundColor: '#FFFFFF'` or `rgba(255,255,255,0.85)`, text
     `#475569`, no `borderWidth`).
4. **Section header**:
   - The section title `Popular News` / «الأكثر قراءة الآن» in bold (18px, `#0F172A`),
     with a `See All` / «عرض الكل» link in soft grey on the other side (13px,
     `#64748B`).
5. **Stacked deck cards (Tinder-style)**:
   - Not an ordinary vertical list, but three cards stacked in place, with the edges of
     the back cards showing at the top:
     - Third (deepest) card: its top shows the red CNN logo.
     - Second card: its top shows the Al Jazeera logo.
     - First (front) card:
       - Pure white background (`#FFFFFF`) with very soft rounded corners
         (`borderRadius: 28`), inner `padding: 16`, and a deep floating shadow
         (`shadowOpacity: 0.08, shadowRadius: 20, elevation: 4`).
       - **Source header**: a round source image (`36×36px, borderRadius: 18`) + the
         source name with a blue verified badge (`✓` in `#2563EB`) + relative time
         (`2 hours ago` in grey `#64748B`) + a three-dot `...` menu button in a white or
         light grey circle on the opposite side.
       - **Title**: two bold lines (`fontSize: 17, lineHeight: 25`) ending with the fire
         emoji `🔥`.
       - **Large image**: a full-width rectangle inside the card (`height: 190-200px,
         borderRadius: 20`) filling the card's inner width.
       - **Engagement bar**:
         - like icon ❤️ + number (`825`);
         - comments icon 💬 + number (`200`);
         - views icon 👁️ + number (`900`);
         - a round share button ↗️ / 🔗 at the far end.
6. **Floating capsule dock**:
   - A white floating capsule fully separate from the screen edges: width
     `~290-310px`, height `~62px`, fully rounded (`borderRadius: 31`), floating `~20px`
     above the home indicator, with a dense soft shadow.
   - Four evenly spaced icons:
     1. **Home**: a distinct round button with a glowing halo and a bright green
        gradient (`#34D399` to `#10B981`), with a dark green house icon (`#064E3B`).
     2. **Video / media**: a video camera icon (`videocam-outline` or
        `play-circle-outline`) in grey, not a flame!
     3. **Bookmarks**: a bookmark icon (`bookmark-outline`).
     4. **Profile**: a user icon (`person-outline`).

---

### B) Screen two: the list feed and article detail (`1000164106.jpg`)

#### 1. The list feed (left half of the reference image)

- **Header**: a round back button `<` on one side, the screen title in the middle
  `News` / «الأخبار» in bold 18px, and a round three-dot `...` button on the other side.
- **Separate stacked vertical feed cards**:
  - Each item is a wide, separate white card (`borderRadius: 24-26, padding: 16,
    marginBottom: 16`) with the same vertical layout as the main card:
    - publisher row at the top: round logo + source name + blue verified badge +
      relative time + three-dot button;
    - the title in the middle, two bold dark lines ending with `🔥`;
    - a large full-width image with rounded corners (`height: 170-190px,
      borderRadius: 18`).
  - **Strict note**: the reference has no compact horizontal cards (text on the right,
    small image on the left); every card in the reference is a full-width vertical card!

#### 2. The article detail screen (right half of the reference image)

- **Not an external WebView!** A native custom reader:
- **Top half (hero image)**:
  - The main article image edge to edge, about `~42-45%` of the screen height.
  - Floating frosted/translucent buttons:
    - a translucent round back button `<` at the top corner;
    - the section title in the middle, `Popular News`, in bright white with image
      pagination dots;
    - a translucent round three-dot `...` button on the other side.
- **Bottom half (curved bottom sheet card)**:
  - A white card with large rounded top corners (`backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 36, borderTopRightRadius: 36`).
  - It overlaps the bottom of the image by about `~24px`.
  - Contents, top to bottom:
    1. **Source row**: round source logo (for example CNN) + source name with the blue
       verified badge + relative time (`2 hours ago`) + a round share button on the
       other side.
    2. **Bold headline**: large bold text, `22px` with a `30px` line height, ending with
       the `🔥` emoji.
    3. **Exact date and time**: a soft grey line, `10 May 2025, 01 pm` (13px,
       `#64748B`).
    4. **Author and likes row (metadata row)**:
       - the author's name (for example `By Daniel Carter`, «بقلم دانييل كارتر» in
         Arabic);
       - the organisation (`BBC News`);
       - the engagement badge: a like icon with a counter (`👍 10k liked` or `❤️ 10k`).
    5. **Editorial body paragraphs**:
       - an elegant Arabic reading font (`Cairo_400Regular`, 16px, `lineHeight: 28px`,
         soft charcoal `#334155`);
       - comfortable editorial margins and spacing between paragraphs.

---

## 2. Gap analysis: the code at the time versus the reference

| # | Element | Code at the time (`apps/mobile`) | Needed to match the reference | Files |
|---|---|---|---|---|
| **1** | **App background** | A flat grey (`#F5F9F6`) on `SafeAreaView` | A soft vertical gradient (`#E4EFE7` to `#85B295`) with `expo-linear-gradient` | `colors.ts`, `index.tsx`, `trending.tsx` |
| **2** | **Home hero section** | A plain `FlatList` starting straight with small cards | A three-card deck stack showing the CNN and Al Jazeera card edges behind the first card | `app/index.tsx` |
| **3** | **News card design** | A compact horizontal row (`flexDirection: 'row'`, small 110×110 image) | A wide white vertical card: publisher at the top, title with `🔥`, wide image ~190px high with 20px corners | `app/index.tsx`, `trending.tsx` |
| **4** | **Card engagement bar** | Missing from the cards | A bottom bar in the card: likes (825), comments (200), views (900) and a share button | `app/index.tsx`, `trending.tsx` |
| **5** | **Card header** | Just a blue source name and a time, no images | Round 36px source logo, blue verified badge `✓`, relative time and a `...` button | `app/index.tsx`, `trending.tsx` |
| **6** | **Article screen (`article.tsx`)** | Just an external `WebView` with a plain white bar | A native reader: full-width cover image with translucent buttons, and a curved bottom sheet (`borderRadius: 36`) for the text and source | `app/article.tsx` |
| **7** | **Bottom dock** | Second icon is a flame (`flame-outline`); the active button is a flat green circle | Second icon is a video camera (`videocam-outline`); the active button is a glowing green gradient halo | `app/index.tsx`, `constants/colors.ts` |
| **8** | **Category pills** | A visible grey `borderWidth: 1` on inactive pills | Floating pure white pills with no border (`borderWidth: 0`); the active one charcoal black | `app/index.tsx` |
| **9** | **Home header** | No "see all" link next to «الأكثر قراءة الآن» | A «عرض الكل» / `See All` link beside the section title, opening the full feed | `app/index.tsx` |

---

## 3. Updated colour and style tokens (Exact Design Tokens)

### Gradients and colours (`apps/mobile/constants/colors.ts`)

```typescript
export const palette = {
  light: {
    // Gradient background
    bgGradientTop: '#E6F0E9',       // soft pastel green, top
    bgGradientMid: '#EEF6F1',       // calm light middle
    bgGradientBottom: '#8FB99F',    // sage green at the bottom, sets off the dock
    
    // Surfaces and cards
    surface: '#FFFFFF',             // pure white for cards
    surfaceTranslucent: 'rgba(255, 255, 255, 0.85)',
    surfaceFrosted: 'rgba(255, 255, 255, 0.45)', // for buttons over images
    
    // Floating navigation dock
    dockBg: '#FFFFFF',
    dockShadow: 'rgba(0, 0, 0, 0.12)',
    dockActiveGradientStart: '#34D399',
    dockActiveGradientEnd: '#10B981',
    dockActiveIcon: '#064E3B',
    
    // Text
    textPrimary: '#0F172A',         // crisp charcoal black
    textSecondary: '#475569',       // readable dark grey
    textMuted: '#64748B',           // grey for metrics and dates
    
    // Pills
    pillActiveBg: '#0F172A',        // classic black
    pillActiveText: '#FFFFFF',
    pillInactiveBg: '#FFFFFF',      // white, no border
    pillInactiveText: '#475569',
    
    // Badges and marks
    verified: '#2563EB',            // official verified blue
    breaking: '#EF4444',            // red for breaking news and the 🔥 marks
    accent: '#10B981',
    
    // Borders
    borderLight: 'rgba(226, 232, 240, 0.6)',
  },
  dark: {
    bgGradientTop: '#0B1511',
    bgGradientMid: '#12221B',
    bgGradientBottom: '#07100D',
    surface: '#182721',
    surfaceTranslucent: 'rgba(24, 39, 33, 0.85)',
    surfaceFrosted: 'rgba(0, 0, 0, 0.45)',
    dockBg: '#182721',
    dockShadow: 'rgba(0, 0, 0, 0.4)',
    dockActiveGradientStart: '#10B981',
    dockActiveGradientEnd: '#059669',
    dockActiveIcon: '#ECFDF5',
    textPrimary: '#F8FAFC',
    textSecondary: '#CBD5E1',
    textMuted: '#94A3B8',
    pillActiveBg: '#F1F5F9',
    pillActiveText: '#0F172A',
    pillInactiveBg: 'rgba(255, 255, 255, 0.1)',
    pillInactiveText: '#CBD5E1',
    verified: '#3B82F6',
    breaking: '#F87171',
    accent: '#34D399',
    borderLight: 'rgba(255, 255, 255, 0.1)',
  },
};
```

---

## 4. Ready-to-build component specifications

### 4.1 Gradient root wrapper
Wrap every screen in `LinearGradient` from `expo-linear-gradient`:
```tsx
import { LinearGradient } from 'expo-linear-gradient';

<LinearGradient
  colors={[t.bgGradientTop, t.bgGradientMid, t.bgGradientBottom]}
  style={styles.rootGradient}
>
  <SafeAreaView style={styles.safeArea} edges={['top']}>
    {/* screen content */}
  </SafeAreaView>
</LinearGradient>
```

### 4.2 Hero deck stack
The three stacked cards on the home screen:
```tsx
<View style={styles.deckContainer}>
  {/* layer 3, the back card (CNN) */}
  <View style={[styles.deckLayer3, { backgroundColor: t.surface }]}>
    <View style={styles.miniBadge}>
      <Text style={styles.miniBadgeText}>CNN</Text>
    </View>
  </View>

  {/* layer 2, the middle card (Al Jazeera) */}
  <View style={[styles.deckLayer2, { backgroundColor: t.surface }]}>
    <View style={styles.miniBadge}>
      <Text style={styles.miniBadgeText}>Al Jazeera</Text>
    </View>
  </View>

  {/* layer 1, the real front card */}
  <TouchableOpacity
    activeOpacity={0.9}
    onPress={() => openArticle(featuredArticle)}
    style={[styles.frontCard, { backgroundColor: t.surface }]}
  >
    {/* card header */}
    <View style={styles.cardHeader}>
      <View style={styles.publisherRow}>
        <Image source={{ uri: featuredArticle.sourceLogo }} style={styles.avatar} />
        <View style={styles.publisherMeta}>
          <View style={styles.nameVerifiedRow}>
            <Text style={[styles.publisherName, { color: t.textPrimary }]}>
              {featuredArticle.sourceName}
            </Text>
            <Ionicons name="checkmark-circle" size={14} color={t.verified} />
          </View>
          <Text style={[styles.timestamp, { color: t.textMuted }]}>
            {relativeTime(featuredArticle.publishedAt)}
          </Text>
        </View>
      </View>
      <TouchableOpacity style={styles.moreBtn}>
        <Ionicons name="ellipsis-vertical" size={18} color={t.textMuted} />
      </TouchableOpacity>
    </View>

    {/* title */}
    <Text style={[styles.deckTitle, { color: t.textPrimary }]} numberOfLines={2}>
      {featuredArticle.title} 🔥
    </Text>

    {/* large image */}
    <Image source={{ uri: featuredArticle.imageUrl }} style={styles.deckImage} />

    {/* bottom engagement bar */}
    <View style={styles.metricsBar}>
      <View style={styles.metricItem}>
        <Ionicons name="heart-outline" size={16} color={t.textMuted} />
        <Text style={[styles.metricText, { color: t.textMuted }]}>825</Text>
      </View>
      <View style={styles.metricItem}>
        <Ionicons name="chatbubble-outline" size={15} color={t.textMuted} />
        <Text style={[styles.metricText, { color: t.textMuted }]}>200</Text>
      </View>
      <View style={styles.metricItem}>
        <Ionicons name="eye-outline" size={16} color={t.textMuted} />
        <Text style={[styles.metricText, { color: t.textMuted }]}>900</Text>
      </View>
      <TouchableOpacity style={styles.shareIconBtn}>
        <Ionicons name="share-outline" size={16} color={t.textMuted} />
      </TouchableOpacity>
    </View>
  </TouchableOpacity>
</View>
```

#### Deck styles (StyleSheet)
```typescript
deckContainer: {
  marginHorizontal: 16,
  marginTop: 10,
  marginBottom: 20,
  position: 'relative',
  alignItems: 'center',
},
deckLayer3: {
  position: 'absolute',
  top: -16,
  width: '84%',
  height: 50,
  borderRadius: 24,
  opacity: 0.6,
  paddingHorizontal: 16,
  paddingTop: 8,
  zIndex: 1,
},
deckLayer2: {
  position: 'absolute',
  top: -8,
  width: '92%',
  height: 50,
  borderRadius: 26,
  opacity: 0.85,
  paddingHorizontal: 16,
  paddingTop: 8,
  zIndex: 2,
},
frontCard: {
  width: '100%',
  borderRadius: 28,
  padding: 16,
  zIndex: 3,
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 10 },
  shadowOpacity: 0.08,
  shadowRadius: 24,
  elevation: 5,
},
cardHeader: {
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'space-between',
  marginBottom: 12,
},
publisherRow: {
  flexDirection: 'row',
  alignItems: 'center',
  gap: 10,
},
avatar: {
  width: 38,
  height: 38,
  borderRadius: 19,
  backgroundColor: '#E2E8F0',
},
publisherMeta: {
  justifyContent: 'center',
},
nameVerifiedRow: {
  flexDirection: 'row',
  alignItems: 'center',
  gap: 4,
},
publisherName: {
  fontFamily: 'Cairo_700Bold',
  fontSize: 14,
},
timestamp: {
  fontFamily: 'Cairo_400Regular',
  fontSize: 11,
},
moreBtn: {
  width: 32,
  height: 32,
  borderRadius: 16,
  alignItems: 'center',
  justifyContent: 'center',
  backgroundColor: '#F8FAFC',
},
deckTitle: {
  fontFamily: 'Cairo_700Bold',
  fontSize: 16,
  lineHeight: 24,
  marginBottom: 12,
},
deckImage: {
  width: '100%',
  height: 190,
  borderRadius: 20,
  marginBottom: 14,
},
metricsBar: {
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'space-between',
  paddingTop: 4,
  paddingHorizontal: 4,
},
metricItem: {
  flexDirection: 'row',
  alignItems: 'center',
  gap: 6,
},
metricText: {
  fontFamily: 'Cairo_600SemiBold',
  fontSize: 12,
},
shareIconBtn: {
  padding: 4,
},
```

---

### 4.3 Floating capsule dock
```tsx
<View style={[styles.dock, { backgroundColor: t.dockBg }]}>
  {/* glowing active Home button */}
  <TouchableOpacity style={styles.dockItemActiveWrap}>
    <LinearGradient
      colors={[t.dockActiveGradientStart, t.dockActiveGradientEnd]}
      style={styles.dockActiveGradient}
    >
      <Ionicons name="home" size={20} color={t.dockActiveIcon} />
    </LinearGradient>
  </TouchableOpacity>

  {/* video button */}
  <TouchableOpacity style={styles.dockItem} onPress={() => router.push('/trending')}>
    <Ionicons name="videocam-outline" size={22} color={t.textMuted} />
  </TouchableOpacity>

  {/* bookmarks button */}
  <TouchableOpacity style={styles.dockItem}>
    <Ionicons name="bookmark-outline" size={20} color={t.textMuted} />
  </TouchableOpacity>

  {/* account button */}
  <TouchableOpacity style={styles.dockItem}>
    <Ionicons name="person-outline" size={20} color={t.textMuted} />
  </TouchableOpacity>
</View>
```

#### Dock styles (StyleSheet)
```typescript
dock: {
  position: 'absolute',
  bottom: 22,
  alignSelf: 'center',
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'space-between',
  width: 290,
  height: 62,
  borderRadius: 31,
  paddingHorizontal: 12,
  shadowColor: '#000',
  shadowOpacity: 0.12,
  shadowRadius: 20,
  shadowOffset: { width: 0, height: 8 },
  elevation: 8,
},
dockItem: {
  width: 44,
  height: 44,
  borderRadius: 22,
  alignItems: 'center',
  justifyContent: 'center',
},
dockItemActiveWrap: {
  width: 46,
  height: 46,
  borderRadius: 23,
  alignItems: 'center',
  justifyContent: 'center',
  shadowColor: '#10B981',
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.35,
  shadowRadius: 10,
  elevation: 6,
},
dockActiveGradient: {
  width: '100%',
  height: '100%',
  borderRadius: 23,
  alignItems: 'center',
  justifyContent: 'center',
},
```

---

### 4.4 Native article screen (`app/article.tsx`)
Instead of a bare WebView, a native reader matching the right half of the second reference (`1000164106.jpg`):

```tsx
<View style={styles.articleRoot}>
  {/* full-width cover image */}
  <View style={styles.heroWrap}>
    <Image source={{ uri: article.imageUrl }} style={styles.heroImage} />
    
    {/* floating translucent header buttons */}
    <SafeAreaView style={styles.heroHeader} edges={['top']}>
      <TouchableOpacity onPress={() => router.back()} style={styles.frostedBtn}>
        <Ionicons name="chevron-back" size={20} color="#FFFFFF" />
      </TouchableOpacity>
      
      <View style={styles.heroTitleWrap}>
        <Text style={styles.heroCategoryTitle}>Popular News</Text>
        {/* Pagination Dots */}
        <View style={styles.dotsRow}>
          <View style={[styles.dot, styles.dotActive]} />
          <View style={styles.dot} />
          <View style={styles.dot} />
        </View>
      </View>

      <TouchableOpacity style={styles.frostedBtn}>
        <Ionicons name="ellipsis-vertical" size={18} color="#FFFFFF" />
      </TouchableOpacity>
    </SafeAreaView>
  </View>

  {/* curved bottom sheet */}
  <ScrollView
    style={[styles.bottomSheet, { backgroundColor: t.surface }]}
    contentContainerStyle={styles.bottomSheetContent}
    showsVerticalScrollIndicator={false}
  >
    {/* source and share row */}
    <View style={styles.sheetPublisherRow}>
      <View style={styles.publisherInfo}>
        <Image source={{ uri: article.sourceLogo }} style={styles.sheetAvatar} />
        <View>
          <View style={styles.nameVerifiedRow}>
            <Text style={[styles.sheetPublisherName, { color: t.textPrimary }]}>
              {article.sourceName}
            </Text>
            <Ionicons name="checkmark-circle" size={14} color={t.verified} />
          </View>
          <Text style={[styles.timestamp, { color: t.textMuted }]}>
            {relativeTime(article.publishedAt)}
          </Text>
        </View>
      </View>
      <TouchableOpacity style={styles.sheetShareBtn}>
        <Ionicons name="share-outline" size={18} color={t.textPrimary} />
      </TouchableOpacity>
    </View>

    {/* headline */}
    <Text style={[styles.sheetTitle, { color: t.textPrimary }]}>
      {article.title} 🔥
    </Text>

    {/* exact publication time */}
    <Text style={[styles.sheetDate, { color: t.textMuted }]}>
      10 May 2025, 01 pm
    </Text>

    {/* author and engagement row; UI strings stay Arabic: "by {author}" / "by the site's editors" */}
    <View style={styles.metaRow}>
      <Text style={[styles.metaText, { color: t.textSecondary }]}>
        {article.author ? `بقلم ${article.author}` : 'بقلم محرري الموقع'}
      </Text>
      <Text style={[styles.metaDot, { color: t.textMuted }]}>•</Text>
      <Text style={[styles.metaText, { color: t.textSecondary }]}>{article.sourceName}</Text>
      <Text style={[styles.metaDot, { color: t.textMuted }]}>•</Text>
      <View style={styles.likeCountWrap}>
        <Ionicons name="thumbs-up" size={14} color={t.textPrimary} />
        <Text style={[styles.metaText, { color: t.textPrimary }]}>10k إعجاب</Text>
      </View>
    </View>

    {/* article body paragraphs */}
    <Text style={[styles.bodyParagraph, { color: t.textSecondary }]}>
      {article.summary ?? article.content}
    </Text>

    {/* optional button: "read the full report on the original site" */}
    <TouchableOpacity
      style={[styles.openWebBtn, { borderColor: t.borderLight }]}
      onPress={() => openInBrowser(article.url)}
    >
      <Text style={[styles.openWebText, { color: t.textPrimary }]}>
        قراءة التقرير الكامل من الموقع الأصلي ↗
      </Text>
    </TouchableOpacity>
  </ScrollView>
</View>
```

#### Native reader styles (StyleSheet)
```typescript
articleRoot: { flex: 1, backgroundColor: '#000000' },
heroWrap: { height: '46%', width: '100%', position: 'relative' },
heroImage: { width: '100%', height: '100%', resizeMode: 'cover' },
heroHeader: {
  position: 'absolute',
  top: 0,
  left: 0,
  right: 0,
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'space-between',
  paddingHorizontal: 16,
  paddingTop: 8,
},
frostedBtn: {
  width: 40,
  height: 40,
  borderRadius: 20,
  backgroundColor: 'rgba(0, 0, 0, 0.35)',
  alignItems: 'center',
  justifyContent: 'center',
},
heroTitleWrap: { alignItems: 'center' },
heroCategoryTitle: {
  color: '#FFFFFF',
  fontFamily: 'Cairo_700Bold',
  fontSize: 16,
  textShadowColor: 'rgba(0,0,0,0.4)',
  textShadowRadius: 6,
},
dotsRow: { flexDirection: 'row', gap: 4, marginTop: 4 },
dot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: 'rgba(255,255,255,0.4)' },
dotActive: { width: 14, backgroundColor: '#FFFFFF' },
bottomSheet: {
  flex: 1,
  marginTop: -30,
  borderTopLeftRadius: 36,
  borderTopRightRadius: 36,
},
bottomSheetContent: {
  padding: 22,
  paddingBottom: 60,
},
sheetPublisherRow: {
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'space-between',
  marginBottom: 16,
},
publisherInfo: { flexDirection: 'row', alignItems: 'center', gap: 10 },
sheetAvatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#E2E8F0' },
sheetPublisherName: { fontFamily: 'Cairo_700Bold', fontSize: 15 },
sheetShareBtn: {
  width: 38,
  height: 38,
  borderRadius: 19,
  backgroundColor: '#F1F5F9',
  alignItems: 'center',
  justifyContent: 'center',
},
sheetTitle: {
  fontFamily: 'Cairo_700Bold',
  fontSize: 21,
  lineHeight: 31,
  marginBottom: 8,
},
sheetDate: {
  fontFamily: 'Cairo_400Regular',
  fontSize: 13,
  marginBottom: 14,
},
metaRow: {
  flexDirection: 'row',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: 8,
  paddingVertical: 10,
  borderTopWidth: StyleSheet.hairlineWidth,
  borderBottomWidth: StyleSheet.hairlineWidth,
  borderColor: '#E2E8F0',
  marginBottom: 16,
},
metaText: { fontFamily: 'Cairo_600SemiBold', fontSize: 13 },
metaDot: { fontSize: 14 },
likeCountWrap: { flexDirection: 'row', alignItems: 'center', gap: 4 },
bodyParagraph: {
  fontFamily: 'Cairo_400Regular',
  fontSize: 15,
  lineHeight: 27,
  marginBottom: 20,
},
openWebBtn: {
  paddingVertical: 14,
  borderRadius: 16,
  borderWidth: 1,
  alignItems: 'center',
  justifyContent: 'center',
  marginTop: 10,
},
openWebText: { fontFamily: 'Cairo_600SemiBold', fontSize: 14 },
```

---

## 5. Action items for the UI developer (Bolt)

1. **Install the gradient library**:
   - install `expo-linear-gradient` in `apps/mobile`:
     ```bash
     pnpm --filter @news/mobile add expo-linear-gradient
     ```
2. **Update the colour file (`apps/mobile/constants/colors.ts`)**:
   - add the gradient keys (`bgGradientTop`, `bgGradientMid`, `bgGradientBottom`) and the
     active-icon glow as listed in section 3 above.
3. **Rebuild the home screen (`apps/mobile/app/index.tsx`)**:
   - wrap the screen in `LinearGradient`;
   - remove the grey border from inactive pills and make them floating pure white;
   - add the three-card `HeroDeckStack` at the top of the screen, in the «الأكثر قراءة
     الآن» (most read now) section, with a «عرض الكل» (see all) link;
   - turn the ordinary list cards into full-width vertical cards (instead of the
     compact horizontal row);
   - change the dock: the second button's icon becomes `videocam-outline`, and the first
     button gets the glowing green halo.
4. **Build the native article screen (`apps/mobile/app/article.tsx`)**:
   - turn the screen from a bare `WebView` into a native reader matching the right half
     of the reference (edge-to-edge top image, curved bottom sheet with
     `borderRadius: 36`, author details, likes, and a comfortable full body text).
5. **Update the trending / news feed screen (`apps/mobile/app/trending.tsx`)**:
   - use the same floating vertical cards with the source header, verified badge, wide
     image and engagement bar.
