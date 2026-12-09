import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useColorScheme,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { fetchFeed, fetchGroupedFeed, fetchLiveStatus, isNetworkFailure } from '../lib/api';
import { beginPageFetch, publishPage, publishGroupedPage } from '../lib/reactionPublish';
import { ClusterSheetHost } from '../components/ClusterCard';
import { useAuth } from '../lib/auth';
import { useDoubleBackToExit, EXIT_MESSAGE } from '../lib/doubleBack';
import type { Article } from '../lib/api';
import { palette } from '../constants/colors';
import type { Theme } from '../constants/colors';
import { HeroDeck } from '../components/HeroDeck';
import { CategoryPills } from '../components/Pills';
import { FloatingDock } from '../components/FloatingDock';
import { VerifyBanner } from '../components/VerifyBanner';
import { FirstRunPrivacyNotice } from '../components/FirstRunPrivacyNotice';
import { useArticleSheet } from '../components/ArticleSheet';
import { FEED_POLL_MS, isFeedStale, mergeFreshPage } from '../lib/feedRefresh';

const PAGE_SIZE = 30;
const AR_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const AR_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

function todayLabel(): string {
  const d = new Date();
  return `${AR_DAYS[d.getDay()]}، ${d.getDate()} ${AR_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export default function FeedScreen() {
  const t: Theme = useColorScheme() === 'dark' ? palette.dark : palette.light;
  const { open: openSheet, isOpen: sheetOpen } = useArticleSheet();
  const { token } = useAuth();

  const [articles, setArticles] = useState<Article[]>([]);
  /** articleId -> distinct outlet count, and the members, for the deck CTA. */
  const [clusterArticle, setClusterArticle] = useState<Article | null>(null);
  // Double-back on the home screen only. While the sheet/reader is up, back
  // closes that instead — the handler consumes nothing in that case.
  const { showHint: showExitHint } = useDoubleBackToExit({
    isOverlayOpen: sheetOpen || clusterArticle !== null,
  });
  const [clusters, setClusters] = useState<
    Record<string, { sourceCount: number; members: Article[] }>
  >({});
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [deckIndex, setDeckIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const offsetRef = useRef(0);
  const hasMoreRef = useRef(true);
  // When the first page was last fetched, for the refresh on return (see feedRefresh).
  const lastLoadedAtRef = useRef<number | null>(null);
  const firstIdRef = useRef<string | null>(null);
  // Read by the in-place refresh, which runs from a timer.
  const articlesRef = useRef<Article[]>([]);
  const deckIndexRef = useRef(0);
  const activeCategoryRef = useRef<string | null>(null);
  // A match the reader cares about is running: the dock's football tab shows a dot.
  // It was a pulsing dot on a header button; that button moved into the dock
  // (#31), so the signal moved with it.
  const [footballLive, setFootballLive] = useState(false);
  // Built once per change of `clusters`, not on every render: a fresh object each
  // render made the deck re-render whenever anything on home changed.
  const clusterSources = useMemo(
    () => Object.fromEntries(Object.entries(clusters).map(([id, c]) => [id, c.sourceCount])),
    [clusters],
  );

  /**
   * 'replace': first page, back to the top when the lead story changed (first
   * load, retry, return to the app). 'merge': first page folded into the deck
   * without moving the reader (refresh while home is open). 'more': next page.
   */
  const load = useCallback(async (mode: 'replace' | 'merge' | 'more') => {
    const replace = mode !== 'more';
    try {
      const offset = replace ? 0 : offsetRef.current;
      const floor = beginPageFetch();
      const data = await fetchFeed(PAGE_SIZE, offset, token);
      publishPage(data, floor);
      // Cluster membership is a second, additive request: the deck renders the
      // same articles, and anything that fails here simply means "no badges".
      const groupedFloor = beginPageFetch();
      fetchGroupedFeed(PAGE_SIZE, offset, token)
        .then((grouped) => {
          publishGroupedPage(grouped.rows, groupedFloor);
          const next: Record<string, { sourceCount: number; members: Article[] }> = {};
          for (const row of grouped.rows) {
            if (row.kind !== 'cluster') continue;
            next[row.lead.id] = { sourceCount: row.sourceCount, members: row.members };
            // Members share the badge, so whichever one is front still shows it.
            for (const m of row.members) {
              next[m.id] = { sourceCount: row.sourceCount, members: row.members };
            }
          }
          setClusters((prev) => ({ ...prev, ...next }));
        })
        .catch(() => {});
      if (mode === 'merge') {
        lastLoadedAtRef.current = Date.now();
        const merged = mergeFreshPage(
          articlesRef.current,
          data,
          deckIndexRef.current,
          activeCategoryRef.current,
        );
        setArticles(merged.articles);
        setDeckIndex(merged.index);
        offsetRef.current = merged.replaced ? data.length : offsetRef.current + merged.added;
        if (merged.replaced) firstIdRef.current = data[0]?.id ?? null;
      } else if (replace) {
        lastLoadedAtRef.current = Date.now();
        setArticles(data);
        offsetRef.current = data.length;
        // Back to the top only when there is something new there; a refresh that
        // brings the same lead story leaves the reader where they were.
        const firstId = data[0]?.id ?? null;
        if (firstId !== firstIdRef.current) setDeckIndex(0);
        firstIdRef.current = firstId;
      } else {
        setArticles((prev) => {
          const seen = new Set(prev.map((a) => a.id));
          return [...prev, ...data.filter((a) => !seen.has(a.id))];
        });
        offsetRef.current += data.length;
      }
      if (mode !== 'merge') hasMoreRef.current = data.length === PAGE_SIZE;
      setError(null);
    } catch (err) {
      setError(
        isNetworkFailure(err)
          ? 'تعذّر الاتصال بالخادم. تحقّق من الإنترنت.'
          : 'تعذّر تحميل الأخبار. حاول مرة أخرى.',
      );
    }
    // `token` matters: the feed is public, but the reaction capsule needs the
    // caller's own reaction. Re-run when the session appears or changes.
  }, [token]);

  // Ask whether anything the reader cares about is live. Recheck on mount and on
  // a slow interval while the screen is open; the query is cheap and cached on
  // the server, and a dot that lags by a minute is still useful.
  //
  // Only while home is the focused screen and the app is in the foreground: home
  // stays mounted under every screen pushed on top of it, and the interval used to
  // keep polling the server from there for the whole session.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      const check = () => {
        if (AppState.currentState !== 'active') return;
        fetchLiveStatus(token)
          .then((s) => {
            if (!cancelled) setFootballLive(s.live);
          })
          .catch(() => {
            /* a silent dot beats an error banner on the home screen */
          });
      };
      check();
      const timer = setInterval(check, 120_000);
      return () => {
        cancelled = true;
        clearInterval(timer);
      };
    }, [token]),
  );

  useEffect(() => {
    load('replace').finally(() => setLoading(false));
  }, [load]);

  articlesRef.current = articles;
  deckIndexRef.current = deckIndex;
  activeCategoryRef.current = activeCategory;

  // Fetch again when the reader comes back to a stale feed: the app returning to
  // the foreground, or home regaining focus from a screen pushed on top of it.
  // Without this the screen kept the stories of its first load for as long as
  // the app stayed alive in the background.
  const refreshIfStale = useCallback(
    (mode: 'replace' | 'merge') => {
      if (isFeedStale(lastLoadedAtRef.current)) {
        // Mark now so a focus and a foreground event together fetch only once.
        lastLoadedAtRef.current = Date.now();
        void load(mode);
      }
    },
    [load],
  );

  // And while home stays open: a timer looks every minute and folds new stories
  // in once the feed is stale, without moving the card the reader is on.
  useFocusEffect(
    useCallback(() => {
      refreshIfStale('replace');
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') refreshIfStale('replace');
      });
      const timer = setInterval(() => {
        if (AppState.currentState === 'active') refreshIfStale('merge');
      }, FEED_POLL_MS);
      return () => {
        sub.remove();
        clearInterval(timer);
      };
    }, [refreshIfStale]),
  );

  // A new category starts the deck over.
  useEffect(() => {
    setDeckIndex(0);
  }, [activeCategory]);

  const loadMore = useCallback(async () => {
    if (!hasMoreRef.current || loadingMore) return;
    setLoadingMore(true);
    await load('more');
    setLoadingMore(false);
  }, [load, loadingMore]);

  const openArticle = useCallback(
    (a: Article) => {
      openSheet(a);
    },
    [openSheet],
  );

  const openSource = useCallback((a: Article) => {
    router.push({ pathname: '/source/[id]', params: { id: a.sourceId } });
  }, []);

  const shown =
    activeCategory === null ? articles : articles.filter((a) => a.category === activeCategory);

  if (loading) {
    return (
      <LinearGradient
        colors={[t.bgGradientTop, t.bgGradientMid, t.bgGradientBottom]}
        style={styles.root}
      >
        <SafeAreaView style={styles.center} edges={['top']}>
          <ActivityIndicator size="large" color={t.accent} />
        </SafeAreaView>
      </LinearGradient>
    );
  }

  if (error && articles.length === 0) {
    return (
      <LinearGradient
        colors={[t.bgGradientTop, t.bgGradientMid, t.bgGradientBottom]}
        style={styles.root}
      >
        <SafeAreaView style={styles.center} edges={['top']}>
          <Text style={[styles.errorText, { color: t.breaking }]}>{error}</Text>
          <TouchableOpacity
            style={[styles.retryBtn, { backgroundColor: t.pillActiveBg }]}
            onPress={() => load('replace')}
          >
            <Text style={[styles.retryText, { color: t.pillActiveText }]}>إعادة المحاولة</Text>
          </TouchableOpacity>
        </SafeAreaView>
      </LinearGradient>
    );
  }

  return (
    <LinearGradient
      colors={[t.bgGradientTop, t.bgGradientMid, t.bgGradientBottom]}
      style={styles.root}
    >
      <SafeAreaView style={styles.root} edges={['top']}>
        <View style={styles.header}>
          <View style={styles.headerTitleWrap}>
            <Text style={[styles.headerDate, { color: t.textMuted }]}>{todayLabel()}</Text>
            <Text
              style={[styles.headerTitle, { color: t.textPrimary }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
            >
              رئيس التحرير
            </Text>
          </View>
          <View style={styles.headerActions}>
            {/* The design draws these as COLOURED glyphs, not flat grey icon
                buttons: 🔥 for trending, 👤 for the profile, and they keep their
                own colour instead of inheriting the muted text tone. */}
            <TouchableOpacity
              style={[styles.circleBtn, { backgroundColor: t.surface }]}
              onPress={() => router.push('/search')}
              accessibilityRole="button"
              accessibilityLabel="بحث"
            >
              <Ionicons name="search" size={18} color={t.accent} />
            </TouchableOpacity>
            {/* «الأكثر تداولاً» moved here from the dock (#27), next to the profile. */}
            <TouchableOpacity
              style={[styles.circleBtn, { backgroundColor: t.surface }]}
              onPress={() => router.push('/trending')}
              accessibilityRole="button"
              accessibilityLabel="الأكثر تداولاً"
            >
              <Text style={styles.coloredGlyph}>🔥</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.circleBtn, { backgroundColor: t.surface }]}
              onPress={() => router.push('/account')}
              accessibilityRole="button"
              accessibilityLabel="حسابي"
            >
              <Ionicons name="person" size={18} color="#F59E0B" />
            </TouchableOpacity>
          </View>
        </View>

        <FirstRunPrivacyNotice t={t} />

        <VerifyBanner t={t} />

        <CategoryPills t={t} active={activeCategory} onChange={setActiveCategory} />

        <View style={styles.deckArea}>
          {shown.length === 0 ? (
            <Text style={[styles.empty, { color: t.textMuted }]}>
              لا توجد أخبار في هذا التصنيف
            </Text>
          ) : (
            <>
              <HeroDeck
                articles={shown}
                index={Math.min(deckIndex, shown.length - 1)}
                onIndexChange={setDeckIndex}
                onNearEnd={loadMore}
                t={t}
                onPress={openArticle}
                onPressSource={openSource}
                clusterSources={clusterSources}
                onPressCluster={(a) => setClusterArticle(a)}
              />
              <ClusterSheetHost
                t={t}
                article={clusterArticle}
                members={clusterArticle ? clusters[clusterArticle.id]?.members : undefined}
                onClose={() => setClusterArticle(null)}
              />
            </>
          )}
        </View>

        {showExitHint ? (
          <View pointerEvents="none" style={styles.exitHintWrap}>
            <View style={[styles.exitHint, { backgroundColor: t.surface }]}>
              <Text style={[styles.exitHintText, { color: t.textSecondary }]}>{EXIT_MESSAGE}</Text>
            </View>
          </View>
        ) : null}

        <FloatingDock t={t} active="home" footballLive={footballLive} />
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 14,
  },
  headerDate: { fontFamily: 'Cairo_400Regular', fontSize: 13, marginBottom: 2 },
  exitHintWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 108,
    alignItems: 'center',
  },
  exitHint: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 18,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  exitHintText: { fontFamily: 'Cairo_600SemiBold', fontSize: 12 },
  /**
   * The title shares the row with two 44dp buttons. The app name measures 197dp
   * at 26sp and 393dp at 2x font scale — wider than the ~263dp available — so the
   * wrapper is allowed to shrink and the text scales down instead of clipping.
   */
  headerTitleWrap: { flex: 1, minWidth: 0, paddingEnd: 8 },
  headerTitle: { fontFamily: 'Cairo_700Bold', fontSize: 26 },
  headerActions: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  // The design's coloured glyphs, sized to sit inside the 40dp circle.
  footballGlyph: { fontSize: 21, lineHeight: 26 },
  coloredGlyph: { fontSize: 17, lineHeight: 22 },
  liveDot: {
    position: 'absolute',
    top: 9,
    insetInlineEnd: 9,
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  // The live dot on the filled football button needs the dark ink, not the accent.
  liveDotOnAccent: {
    position: 'absolute',
    top: 7,
    insetInlineEnd: 7,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#062014',
  },
  footballBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  deckArea: {
    flex: 1,
    marginTop: 14,
    // Clear the floating dock.
    paddingBottom: 100,
  },
  empty: { textAlign: 'center', marginTop: 40, fontFamily: 'Cairo_400Regular', fontSize: 14 },
  errorText: { fontSize: 16, textAlign: 'center', marginBottom: 16 },
  retryBtn: { paddingHorizontal: 24, paddingVertical: 10, borderRadius: 999 },
  retryText: { fontFamily: 'Cairo_600SemiBold' },
});
