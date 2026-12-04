import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useColorScheme,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { palette } from '../../constants/colors';
import type { Theme } from '../../constants/colors';
import { TeamCrest } from '../../components/TeamCrest';
import { cairoDay, dayMonth, matchDayLabel } from '../../lib/dates';
import {
  fetchCommentator,
  isNetworkFailure,
  logoUrl,
  type CommentatorMatch,
  type CommentatorPage,
} from '../../lib/api';

/**
 * The commentator page (#84), built to the approved preview.
 *
 * Opened from the commentator button on the match screen. What the sources give:
 *   * name, photo and nationality from FilGoal's person page;
 *   * an age only when the birth date is real (FilGoal's 1 January placeholders
 *     are dropped on the server, so no invented age reaches this screen);
 *   * a short bio only when Arabic Wikipedia has a page about this commentator.
 * A missing field is left out, never shown blank.
 *
 * FilGoal names commentators on match day, so «مبارياته الجاية» usually holds
 * today's matches; the owner chose to also show the latest matches the server
 * recorded, under «آخر مباريات علّق عليها».
 */

export default function CommentatorScreen() {
  const t: Theme = useColorScheme() === 'dark' ? palette.dark : palette.light;
  const { id } = useLocalSearchParams<{ id: string }>();
  const [page, setPage] = useState<CommentatorPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [photoFailed, setPhotoFailed] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      setPage(await fetchCommentator(id));
    } catch (err) {
      setError(isNetworkFailure(err) ? 'تعذّر الاتصال. حاول مرة أخرى.' : 'تعذّر تحميل بيانات المعلق.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const openMatch = (m: CommentatorMatch) =>
    router.push({ pathname: '/matches/[id]', params: { id: m.matchId, date: m.date } });

  const profile = page?.profile;
  const photo = !photoFailed ? logoUrl(profile?.photo) : null;
  const initial = (profile?.name ?? '').trim().charAt(0);

  const matchCard = (m: CommentatorMatch, past: boolean) => {
    const hasScore = m.homeScore !== null && m.awayScore !== null;
    const live = m.status === 'live';
    return (
      <TouchableOpacity
        key={m.matchId}
        onPress={() => openMatch(m)}
        style={[styles.card, { backgroundColor: t.surface, borderColor: t.borderLight }]}
        accessibilityRole="button"
        accessibilityLabel={`${m.home} ضد ${m.away}`}
      >
        <View style={styles.cardTop}>
          <Text style={[styles.cardComp, { color: t.textMuted }]} numberOfLines={1}>
            {m.competitionName}
          </Text>
          <Text style={[styles.cardWhen, { color: live ? t.liveRed : past ? t.textMuted : t.accent }]}>
            {live ? 'مباشر' : [matchDayLabel(m.date), m.kickoff].filter(Boolean).join(' • ')}
          </Text>
        </View>
        <View style={styles.cardTeams}>
          <View style={[styles.cardSide, styles.cardSideStart]}>
            <TeamCrest logo={m.homeLogo} name={m.home} size={30} t={t} />
            <Text style={[styles.cardTeam, { color: t.textPrimary }]} numberOfLines={1}>
              {m.home}
            </Text>
          </View>
          <Text style={[hasScore ? styles.cardScore : styles.cardVs, { color: hasScore ? t.textPrimary : t.textDim }]}>
            {hasScore ? `${m.homeScore} - ${m.awayScore}` : 'ضد'}
          </Text>
          <View style={[styles.cardSide, styles.cardSideEnd]}>
            <Text style={[styles.cardTeam, { color: t.textPrimary }]} numberOfLines={1}>
              {m.away}
            </Text>
            <TeamCrest logo={m.awayLogo} name={m.away} size={30} t={t} />
          </View>
        </View>
        {m.channel ? (
          <View style={styles.cardChannel}>
            <Ionicons name="tv-outline" size={14} color={t.textMuted} />
            <Text style={[styles.cardChannelText, { color: t.textSecondary }]} numberOfLines={1}>
              {m.channel}
            </Text>
          </View>
        ) : null}
      </TouchableOpacity>
    );
  };

  return (
    <LinearGradient colors={[t.bgGradientTop, t.bgGradientMid, t.bgGradientBottom]} style={styles.root}>
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={[styles.headerBtn, { backgroundColor: t.badgePlate, borderColor: t.borderLight }]}
            accessibilityRole="button"
            accessibilityLabel="رجوع"
          >
            <Ionicons name="chevron-forward" size={20} color={t.textPrimary} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: t.textPrimary }]}>المعلق</Text>
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={t.accent} />
          </View>
        ) : error || !page ? (
          <View style={styles.center}>
            <Text style={[styles.emptyTitle, { color: t.textPrimary }]}>{error ?? 'تعذّر تحميل بيانات المعلق.'}</Text>
            <TouchableOpacity style={[styles.retry, { borderColor: t.accent }]} onPress={load} accessibilityRole="button">
              <Text style={{ color: t.accent }}>إعادة المحاولة</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.list}>
            <LinearGradient
              colors={[t.cardGradientStart, t.cardGradientEnd]}
              style={[styles.hero, { borderColor: t.borderLight }]}
            >
              {photo ? (
                <Image
                  source={{ uri: photo }}
                  onError={() => setPhotoFailed(true)}
                  style={[styles.photo, { borderColor: t.accentBorder, backgroundColor: t.monogramBg }]}
                  accessibilityRole="image"
                  accessibilityLabel={profile?.name ?? 'صورة المعلق'}
                />
              ) : (
                <View style={[styles.photo, { borderColor: t.accentBorder, backgroundColor: t.monogramBg }]}>
                  {initial ? (
                    <Text style={[styles.initial, { color: t.monogramInk }]}>{initial}</Text>
                  ) : (
                    <Ionicons name="mic-outline" size={36} color={t.monogramInk} />
                  )}
                </View>
              )}
              {profile?.name ? (
                <Text style={[styles.name, { color: t.textPrimary }]}>{profile.name}</Text>
              ) : null}
              {profile?.nationality || (profile?.age !== null && profile?.age !== undefined) ? (
                <View style={styles.chips}>
                  {profile?.nationality ? (
                    <View style={[styles.chip, { backgroundColor: t.accentSoft, borderColor: t.accentBorder }]}>
                      <Text style={[styles.chipText, { color: t.accent }]}>{profile.nationality}</Text>
                    </View>
                  ) : null}
                  {profile?.age !== null && profile?.age !== undefined ? (
                    <View style={[styles.chip, { backgroundColor: t.badgePlate, borderColor: 'transparent' }]}>
                      <Text style={[styles.chipText, { color: t.textSecondary }]}>{`${profile.age} سنة`}</Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
              {profile?.bio ? (
                <Text style={[styles.bio, { color: t.textSecondary }]}>{profile.bio}</Text>
              ) : null}
              {profile?.bio && profile.bioSource ? (
                <TouchableOpacity
                  onPress={() => Linking.openURL(profile.bioSource!.url).catch(() => {})}
                  accessibilityRole="link"
                >
                  <Text style={[styles.bioSource, { color: t.textMuted }]}>
                    {`المصدر: ${profile.bioSource.name}`}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </LinearGradient>

            <View style={styles.sectionRow}>
              <Text style={[styles.section, { color: t.textPrimary }]}>مبارياته الجاية</Text>
              <Text style={[styles.sectionHint, { color: t.textMuted }]}>{`لحد ${dayMonth(cairoDay(7))}`}</Text>
            </View>
            {page.upcoming.length ? (
              <>
                {page.upcoming.map((m) => matchCard(m, false))}
                <Text style={[styles.note, { color: t.textMuted }]}>
                  أسماء المعلقين بتتعلن يوم الماتش، فالقايمة بتكبر مع الوقت.
                </Text>
              </>
            ) : (
              <View style={[styles.empty, { backgroundColor: t.badgePlate, borderColor: t.borderLight }]}>
                <Ionicons name="calendar-outline" size={28} color={t.textDim} />
                <Text style={[styles.emptyTitle, { color: t.textPrimary }]}>مفيش مباريات متعلنة لسه</Text>
                <Text style={[styles.note, styles.centerText, { color: t.textMuted }]}>
                  أسماء المعلقين بتتعلن يوم الماتش. ارجع للصفحة دي النهارده بالليل أو بكره.
                </Text>
              </View>
            )}

            {page.recent.length ? (
              <>
                <Text style={[styles.section, styles.sectionGap, { color: t.textPrimary }]}>
                  آخر مباريات علّق عليها
                </Text>
                {page.recent.map((m) => matchCard(m, true))}
              </>
            ) : null}
          </ScrollView>
        )}
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  safe: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 },
  headerBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  headerTitle: { fontFamily: 'Cairo_700Bold', fontSize: 17 },
  list: { paddingHorizontal: 16, paddingBottom: 40, gap: 10 },
  hero: { borderRadius: 22, borderWidth: 1, paddingVertical: 20, paddingHorizontal: 16, alignItems: 'center', gap: 10 },
  photo: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: { fontFamily: 'Cairo_700Bold', fontSize: 36 },
  name: { fontFamily: 'Cairo_700Bold', fontSize: 24, textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  chip: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, borderWidth: 1 },
  chipText: { fontFamily: 'Cairo_600SemiBold', fontSize: 13 },
  bio: { fontFamily: 'Cairo_400Regular', fontSize: 14, lineHeight: 24, textAlign: 'center' },
  bioSource: { fontFamily: 'Cairo_400Regular', fontSize: 12 },
  sectionRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 10 },
  section: { fontFamily: 'Cairo_700Bold', fontSize: 17 },
  sectionGap: { marginTop: 10 },
  sectionHint: { fontFamily: 'Cairo_400Regular', fontSize: 12 },
  card: { borderRadius: 18, borderWidth: 1, padding: 14, gap: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardComp: { fontFamily: 'Cairo_400Regular', fontSize: 12, flexShrink: 1 },
  cardWhen: { fontFamily: 'Cairo_700Bold', fontSize: 12 },
  cardTeams: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardSide: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardSideStart: { justifyContent: 'flex-start' },
  cardSideEnd: { justifyContent: 'flex-end' },
  cardTeam: { fontFamily: 'Cairo_700Bold', fontSize: 15, flexShrink: 1 },
  cardVs: { fontFamily: 'Cairo_400Regular', fontSize: 13 },
  cardScore: { fontFamily: 'Cairo_700Bold', fontSize: 16, fontVariant: ['tabular-nums'] },
  cardChannel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardChannelText: { fontFamily: 'Cairo_400Regular', fontSize: 12 },
  note: { fontFamily: 'Cairo_400Regular', fontSize: 12, lineHeight: 20 },
  centerText: { textAlign: 'center' },
  empty: { borderRadius: 18, borderWidth: 1, padding: 18, alignItems: 'center', gap: 6 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 28 },
  emptyTitle: { fontFamily: 'Cairo_700Bold', fontSize: 15, textAlign: 'center' },
  retry: { marginTop: 6, paddingHorizontal: 18, paddingVertical: 9, borderRadius: 14, borderWidth: 1 },
});
