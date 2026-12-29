import { Text } from "@/components/app-text";
import { PrimaryButton } from "@/components/primary-button";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { responsiveFontSize } from "@/constants/responsive-typography";
import { BrandColors } from "@/constants/theme";
import { api, ApiError, KrooIqAnswerResult, KrooIqQuiz } from "@/services/api";
import { fetchHomeDashboard } from "@/store/dashboard-slice";
import { useAppDispatch, useAppSelector } from "@/store/hooks";

const c = {
  green: BrandColors.greenDeep,
  cream: BrandColors.line,
  ink: BrandColors.ink,
  copper: BrandColors.copper,
  copperDark: BrandColors.copperDark,
  success: BrandColors.progressGreen,
  rule: BrandColors.line,
};
type Question = {
  id: string;
  information: string;
  prompt: string;
  answers: string[];
  imageUrl?: string;
};
type Stage = "briefing" | "question" | "answer" | "result";
type ErrorAction = "retry" | "subscribe" | null;

function PaperBorder({ wide = false }: { wide?: boolean }) {
  return (
    <Image
      pointerEvents="none"
      source={
        wide
          ? require("@/assets/images/other/border_2.webp")
          : require("@/assets/images/other/border_1.webp")
      }
      style={StyleSheet.absoluteFillObject}
      contentFit="fill"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}

export default function CommunityScreen() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { status: subscriptionStatus, isKrooPlus } = useAppSelector(
    (state) => state.subscription,
  );
  const isSignedIn = useAppSelector((state) => state.profile.isSignedIn);
  const userId = useAppSelector((state) => state.profile.userId);
  const savedKrooIqScore = useAppSelector(
    (state) => state.dashboard.data?.challengeProgress?.krooIqScore ?? 0,
  );
  const [quiz, setQuiz] = useState<KrooIqQuiz | null>(null);
  const [stage, setStage] = useState<Stage>("briefing");
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<KrooIqAnswerResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [errorAction, setErrorAction] = useState<ErrorAction>(null);
  const [previewCompleted, setPreviewCompleted] = useState(false);
  const questions = quiz?.questions ?? [];
  const question = questions[index];
  const correct = quiz?.attempt.correctCount ?? 0;
  const score = quiz?.attempt.scoreAfter ?? savedKrooIqScore;
  const progress = index + 1;
  const previewKey = userId ? `kroo-iq-preview-completed:${userId}` : null;

  const load = useCallback(async () => {
    if (!isSignedIn) return;
    setLoading(true);
    setError("");
    setErrorAction(null);
    try {
      setPreviewCompleted(
        previewKey
          ? (await AsyncStorage.getItem(previewKey).catch(() => null)) ===
              "true"
          : false,
      );
      let loaded: KrooIqQuiz;
      try {
        loaded = await api.krooIqToday();
      } catch (cause) {
        if (!(cause instanceof ApiError) || cause.status < 500) throw cause;
        await new Promise((resolve) => setTimeout(resolve, 500));
        loaded = await api.krooIqToday();
      }
      setQuiz(loaded);
      if (loaded.isPreview && loaded.attempt.completed) {
        setPreviewCompleted(true);
        if (previewKey) void AsyncStorage.setItem(previewKey, "true");
      }
      const initialImages = [
        loaded.destination.heroImage,
        ...loaded.questions.slice(0, 2).map((item) => item.imageUrl),
      ].filter(Boolean);
      if (initialImages.length)
        void Image.prefetch(initialImages, "memory-disk");
      const answered = loaded.attempt.answers.length;
      setIndex(Math.min(answered, Math.max(loaded.questions.length - 1, 0)));
      setStage(loaded.attempt.completed ? "result" : "briefing");
    } catch (cause) {
      if (
        cause instanceof ApiError &&
        cause.status === 403 &&
        cause.message.includes("You completed the free preview")
      ) {
        setQuiz(null);
        setPreviewCompleted(true);
        if (previewKey) void AsyncStorage.setItem(previewKey, "true");
        return;
      }
      const message =
        cause instanceof Error
          ? cause.message
          : "Could not load today's Kroo IQ quiz.";
      setQuiz(null);
      setError(message);
      setErrorAction(
        cause instanceof ApiError && cause.status === 403
          ? "subscribe"
          : message.includes("completed all available")
            ? null
            : "retry",
      );
    } finally {
      setLoading(false);
    }
  }, [isSignedIn, previewKey]);

  useFocusEffect(
    useCallback(() => {
      if (isSignedIn) void dispatch(fetchHomeDashboard());
      void load();
      let currentDay = new Date().toDateString();
      const refreshOnNewDay = setInterval(() => {
        const day = new Date().toDateString();
        if (day !== currentDay) {
          currentDay = day;
          void load();
        }
      }, 60_000);
      return () => clearInterval(refreshOnNewDay);
    }, [dispatch, isSignedIn, isKrooPlus, load]),
  );

  const confirm = async () => {
    if (selected === null || !question || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const result = await api.submitKrooIqAnswer(question.id, selected);
      setFeedback(result);
      setQuiz((current) =>
        current ? { ...current, attempt: result.attempt } : current,
      );
      if (quiz?.isPreview && result.attempt.completed) {
        setPreviewCompleted(true);
        if (previewKey) void AsyncStorage.setItem(previewKey, "true");
      }
      if (result.attempt.completed) void dispatch(fetchHomeDashboard());
      setStage("answer");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not submit your answer.",
      );
    } finally {
      setSubmitting(false);
    }
  };
  const next = () => {
    if (feedback?.attempt.completed || index === questions.length - 1)
      setStage("result");
    else {
      setIndex((v) => v + 1);
      setSelected(null);
      setFeedback(null);
      setStage("briefing");
    }
  };
  const destination = quiz?.destination;
  return (
    <SafeAreaView style={s.safe} edges={["top"]}>
      <ScrollView
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
      >
        <Header />
        <ScoreCard score={score} />
        {subscriptionStatus === "loading" || loading ? (
          <ActivityIndicator style={s.loader} color={BrandColors.copper} />
        ) : !isSignedIn ? (
          <Locked onPress={() => router.replace("/welcome")} />
        ) : !isKrooPlus &&
          (quiz?.isPreview === false ||
            (previewCompleted && stage !== "answer")) ? (
          <KeepLearning
            onJoin={() => router.navigate("/(tabs)/kroo_plus" as never)}
          />
        ) : error && !quiz ? (
          <Message
            text={error}
            actionLabel={
              errorAction === "subscribe"
                ? "Enter Kroo+"
                : errorAction === "retry"
                  ? "Try Again"
                  : undefined
            }
            onRetry={
              errorAction === "subscribe"
                ? () => router.navigate("/(tabs)/kroo_plus" as never)
                : errorAction === "retry"
                  ? load
                  : undefined
            }
          />
        ) : stage === "result" ? (
          <Result
            correct={correct}
            total={questions.length}
            before={quiz?.attempt.scoreBefore ?? 0}
            score={score}
            actionLabel={
              quiz?.isPreview && !isKrooPlus
                ? "Unlock Lesson 1 with Kroo+"
                : undefined
            }
            onPress={
              quiz?.isPreview && !isKrooPlus
                ? () => router.navigate("/(tabs)/kroo_plus" as never)
                : undefined
            }
          />
        ) : (
          <>
            {error ? <Text style={s.inlineError}>{error}</Text> : null}
            <Destination
              progress={progress}
              destination={destination}
              isPreview={quiz?.isPreview ?? false}
              total={questions.length}
            />
            {stage === "briefing" && question ? (
              <QuestionBriefing question={question} />
            ) : stage === "question" && question ? (
              <Quiz
                index={index}
                question={question}
                selected={selected}
                onSelect={setSelected}
              />
            ) : question && feedback ? (
              <Feedback
                question={question}
                result={feedback}
                imageUrl={question.imageUrl}
              />
            ) : null}
            <View style={{ marginTop: 16 }}></View>
            <Action
              disabled={
                submitting || (stage === "question" && selected === null)
              }
              label="Continue"
              onPress={
                stage === "briefing"
                  ? () => setStage("question")
                  : stage === "question"
                    ? confirm
                    : next
              }
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Header() {
  return (
    <View style={s.header}>
      <Image
        source={require("../../assets/images/kroo_logo_text.png")}
        style={s.logo}
        contentFit="contain"
      />
    </View>
  );
}
function ScoreCard({ score }: { score: number }) {
  return (
    <View style={s.scoreCard}>
      <Image
        source={require("../../assets/images/other/kroo_back.webp")}
        style={s.scoreFrame}
        contentFit="fill"
      />
      <View style={s.scoreCenter}>
        <View style={s.iqRow}>
          <Text style={s.iqLabel}>KROO IQ</Text>
        </View>
        <Text style={s.score}>{score.toFixed(2)}</Text>
        <Text style={s.scoreCaption}>Test your travel knowledge</Text>
      </View>
    </View>
  );
}
function Destination({
  progress,
  destination,
  isPreview,
  total,
}: {
  progress: number;
  destination?: KrooIqQuiz["destination"];
  isPreview: boolean;
  total: number;
}) {
  return (
    <View style={[s.paper, s.destination]}>
      <PaperBorder wide />
      <View style={s.destinationTop}>
        <View style={{ flex: 1 }}>
          <Text style={s.eyebrow}>{""}</Text>
          <View style={s.destinationNameRow}>
            {destination?.flag ? (
              <Text style={s.destinationFlag}>{destination.flag}</Text>
            ) : null}
            <Text style={s.destinationTitle}>{destination?.name}</Text>
          </View>
          <View style={s.location}>
            {/* <Ionicons name="location" size={17} color={c.ink} /> */}
            <Text style={s.locationText}>
              {""}
              {/* {destination?.region ?? "Travel knowledge"} */}
            </Text>
          </View>
        </View>
        {destination?.heroImage ? (
          <View style={s.destinationStampFrame}>
            <Image
              source={{ uri: destination.heroImage }}
              style={s.destinationStamp}
              contentFit="cover"
              cachePolicy="memory-disk"
              priority="high"
              transition={120}
            />
          </View>
        ) : null}
      </View>
      <View style={s.progressRow}>
        <Text style={s.progressLabel}>Daily Quiz Progress</Text>
        <View style={s.progressDots}>
          {Array.from({ length: total }).map((_, i) => (
            <View key={i} style={[s.smallDot, i < progress && s.done]} />
          ))}
        </View>
        <Text style={s.progressCount}>
          {progress} / {total}
        </Text>
      </View>
    </View>
  );
}
function Quiz({
  index,
  question,
  selected,
  onSelect,
}: {
  index: number;
  question: Question;
  selected: number | null;
  onSelect: (n: number) => void;
}) {
  return (
    <View style={[s.paper, s.quiz]}>
      <PaperBorder />
      <Text style={s.eyebrow}>{index + 1}. QUESTION</Text>
      <Text style={s.question}>{question.prompt}</Text>
      <View style={s.answers}>
        {question.answers.map((answer, i) => (
          <TouchableOpacity
            key={answer}
            style={[s.answer, selected === i && s.answerSelected]}
            onPress={() => onSelect(i)}
          >
            <View style={[s.letter, selected === i && s.letterSelected]}>
              <Text style={[s.letterText, selected === i && s.white]}>
                {String.fromCharCode(65 + i)}
              </Text>
            </View>
            <Text style={s.answerText}>{answer}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}
function QuestionBriefing({ question }: { question: Question }) {
  return (
    <View style={[s.paper, s.quiz]}>
      <PaperBorder />
      {question.imageUrl ? (
        <Image
          source={{ uri: question.imageUrl }}
          style={s.questionImage}
          contentFit="cover"
          cachePolicy="memory-disk"
          priority="high"
          transition={120}
        />
      ) : null}
      <Text style={s.briefingText}>{question.information}</Text>
    </View>
  );
}
function Feedback({
  question,
  result,
  imageUrl,
}: {
  question: Question;
  result: KrooIqAnswerResult;
  imageUrl?: string;
}) {
  const correct = result.correct;
  return (
    <View style={[s.paper, s.feedback]}>
      <PaperBorder />
      <View style={s.feedbackHead}>
        <Ionicons
          name={correct ? "checkmark-circle" : "close-circle"}
          size={55}
          color={correct ? c.success : c.copperDark}
        />
        <Text style={[s.feedbackTitle, !correct && { color: c.copperDark }]}>
          {correct ? "Correct!" : "Not quite"}
        </Text>
      </View>
      <Text style={s.feedbackText}>{result.explanation}</Text>
      {!correct && (
        <Text style={s.correctAnswer}>
          Correct answer: {question.answers[result.correctAnswer]}
        </Text>
      )}
      {imageUrl ? (
        <Image
          source={{ uri: imageUrl }}
          style={s.feedbackImage}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={120}
        />
      ) : null}
    </View>
  );
}
function Result({
  correct,
  total,
  before,
  score,
  actionLabel,
  onPress,
}: {
  correct: number;
  total: number;
  before: number;
  score: number;
  actionLabel?: string;
  onPress?: () => void;
}) {
  return (
    <View style={[s.paper, s.result]}>
      <PaperBorder />
      <Text style={s.resultEyebrow}>TODAY&apos;S KROO IQ</Text>
      <Text style={s.resultNumber}>
        {correct} / {total}
      </Text>
      <Text style={s.resultLabel}>Correct</Text>
      <View style={s.rule} />
      <Text style={s.gain}>+{(score - before).toFixed(2)}</Text>
      <Text style={s.resultLabel}>Kroo IQ</Text>
      <View style={s.scoreChange}>
        <Text style={s.changeLabel}>Your Kroo IQ</Text>
        <Text style={s.changeNumber}>
          {before.toFixed(2)} → {score.toFixed(2)}
        </Text>
      </View>
      <Text style={s.great}>Great Explorer!</Text>
      <Text style={s.comeBack}>
        Come back tomorrow{"\n"}to discover somewhere new.
      </Text>
      {actionLabel && onPress ? (
        <Action label={actionLabel} onPress={onPress} />
      ) : null}
    </View>
  );
}
function Locked({ onPress }: { onPress: () => void }) {
  return (
    <View style={[s.paper, s.locked]}>
      <PaperBorder />
      <View style={s.lockIcon}>
        <Ionicons name="bulb" size={39} color={c.copper} />
      </View>
      <Text style={s.lockTitle}>Start with free Lesson 0</Text>
      <Text style={s.lockCopy}>
        Lesson 0 is free. Join Kroo+ to unlock Lesson 1 and the lessons after
        it.
      </Text>
      <Action label="Sign in to start" onPress={onPress} />
    </View>
  );
}
function KeepLearning({ onJoin }: { onJoin: () => void }) {
  return (
    <View style={[s.paper, s.keepLearning]}>
      <PaperBorder />
      <View style={s.keepIcon}>
        <Ionicons name="globe-outline" size={48} color={c.copperDark} />
        <Ionicons
          name="book-outline"
          size={35}
          color={c.copperDark}
          style={s.keepBook}
        />
      </View>
      <Text style={s.keepTitle}>KEEP LEARNING</Text>
      <View style={s.keepDivider}>
        <View style={s.keepRule} />
        <Text style={s.keepDiamond}>◇</Text>
        <View style={s.keepRule} />
      </View>
      <Text style={s.keepCopy}>
        <Text style={s.keepLead}>Your first Kroo IQ lesson is free.</Text>
        {"\n"}Become a Kroo+ member to unlock daily lessons, test your travel
        knowledge, and keep increasing your Kroo IQ Score.
      </Text>
      <PrimaryButton
        label="Join Kroo+"
        onPress={onJoin}
        style={s.keepButton}
        textStyle={s.keepButtonText}
      />
      <View style={s.keepDivider}>
        <View style={s.keepRule} />
        <Text style={s.keepDiamond}>◇</Text>
        <View style={s.keepRule} />
      </View>
      <View style={s.keepFooter}>
        <Ionicons name="trophy-outline" size={34} color={c.copperDark} />
        <Text style={s.keepFootnote}>
          Reach 85+ Kroo IQ to complete one of your Dream Vacation requirements.
        </Text>
      </View>
    </View>
  );
}
function Message({
  text,
  actionLabel,
  onRetry,
}: {
  text: string;
  actionLabel?: string;
  onRetry?: () => void;
}) {
  return (
    <View style={[s.paper, s.messageCard]}>
      <PaperBorder />
      <Ionicons name="cloud-offline-outline" size={36} color={c.copperDark} />
      <Text style={s.messageText}>{text}</Text>
      {actionLabel && onRetry ? (
        <Action label={actionLabel} onPress={onRetry} />
      ) : null}
    </View>
  );
}
function Action({
  label,
  onPress,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return <PrimaryButton label={label} disabled={disabled} onPress={onPress} />;
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BrandColors.green },
  loader: { marginTop: 70 },
  inlineError: {
    marginTop: 10,
    textAlign: "center",
    color: BrandColors.white,
    fontFamily: "Lora_600SemiBold",
    fontSize: responsiveFontSize(12),
  },
  messageCard: { marginTop: 20, padding: 24, alignItems: "center", gap: 18 },
  messageText: {
    color: c.ink,
    textAlign: "center",
    fontFamily: "Lora_600SemiBold",
    fontSize: responsiveFontSize(14),
  },
  keepLearning: {
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
    alignItems: "center",
  },
  keepIcon: { width: 68, height: 56, alignItems: "flex-start" },
  keepBook: { position: "absolute", right: 0, bottom: 0 },
  keepTitle: {
    color: c.green,
    fontFamily: "Lora_700Bold",
    fontSize: responsiveFontSize(31),
    textAlign: "center",
  },
  keepDivider: {
    marginVertical: 8,
    width: "80%",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  keepRule: { flex: 1, height: 1, backgroundColor: c.copperDark },
  keepDiamond: {
    color: c.copperDark,
    fontSize: responsiveFontSize(17),
  },
  keepCopy: {
    color: c.ink,
    fontFamily: "Lora_400Regular",
    fontSize: responsiveFontSize(18),
    lineHeight: responsiveFontSize(28),
    textAlign: "center",
  },
  keepLead: { fontFamily: "Lora_700Bold" },
  keepButton: { width: "85%", marginTop: 20, backgroundColor: c.copperDark },
  keepButtonText: { fontSize: responsiveFontSize(20), textTransform: "none" },
  keepFooter: { flexDirection: "row", alignItems: "center", gap: 12 },
  keepFootnote: {
    flex: 1,
    color: c.copperDark,
    fontFamily: "Lora_600SemiBold",
    fontSize: responsiveFontSize(14),
    lineHeight: responsiveFontSize(20),
  },
  content: { paddingHorizontal: 12, paddingBottom: 22 },
  header: {
    paddingHorizontal: 7,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  logo: { width: 132, height: 54, flex: 1, alignItems: "center" },
  scoreCard: {
    marginVertical: 8,
    minHeight: 156,
    flexDirection: "row",
    alignItems: "center",
    position: "relative",
    width: "100%",
  },
  scoreFrame: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
  },
  scoreCenter: { flex: 1, alignItems: "center" },
  iqRow: { flexDirection: "row", alignItems: "center", gap: 9 },
  iqLabel: {
    color: BrandColors.white,
    fontFamily: "Lora_700Bold",
    fontSize: responsiveFontSize(22),
    letterSpacing: 4,
  },
  score: {
    color: BrandColors.white,
    fontFamily: "Lora_700Bold",
    fontSize: responsiveFontSize(54),
    lineHeight: responsiveFontSize(60),
  },
  scoreCaption: {
    color: BrandColors.white,
    fontFamily: "Lora_500Medium",
    fontSize: responsiveFontSize(16),
  },
  paper: {
    position: "relative",
    backgroundColor: "transparent",
    overflow: "hidden",
    ...Platform.select({
      web: { boxShadow: "0 3px 5px rgba(0, 0, 0, 0.2)" },
      default: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.2,
        shadowRadius: 5,
        elevation: 3,
      },
    }),
  },
  destination: { marginTop: 4, paddingHorizontal: 15, paddingTop: 10 },
  destinationTop: { minHeight: 80, flexDirection: "row", alignItems: "center" },
  eyebrow: {
    color: c.ink,
    fontFamily: "Lora_700Bold",
    fontSize: responsiveFontSize(12),
    letterSpacing: 2.1,
  },
  destinationTitle: {
    color: c.ink,
    fontFamily: "Lora_700Bold",
    fontSize: responsiveFontSize(29),
    flexShrink: 1,
  },
  destinationNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  destinationFlag: {
    marginTop: 4,
    fontSize: responsiveFontSize(28),
    lineHeight: responsiveFontSize(32),
  },
  location: {
    marginTop: 3,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  locationText: {
    color: c.ink,
    fontFamily: "Lora_600SemiBold",
    fontSize: responsiveFontSize(13),
  },
  destinationStampFrame: {
    width: 120,
    height: 80,
    padding: 3,
    borderColor: c.ink,
    borderRadius: 7,
  },
  destinationStamp: { width: "100%", height: "100%", borderRadius: 4 },
  progressRow: {
    minHeight: 35,
    flexDirection: "row",
    alignItems: "center",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.rule,
  },
  progressLabel: {
    color: c.ink,
    fontFamily: "Lora_600SemiBold",
    fontSize: responsiveFontSize(12),
  },
  progressDots: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "center",
    gap: 3,
  },
  smallDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: c.ink,
  },
  done: { backgroundColor: c.copper, borderColor: c.copper },
  progressCount: {
    color: c.ink,
    fontFamily: "Lora_700Bold",
    fontSize: responsiveFontSize(12),
  },
  quiz: { marginTop: 14, padding: 18 },
  question: {
    marginTop: 16,
    color: c.ink,
    fontFamily: "Lora_700Bold",
    fontSize: responsiveFontSize(18),
    lineHeight: responsiveFontSize(24),
  },
  questionImage: {
    width: "100%",
    aspectRatio: 1.5,
    borderRadius: 8,
  },
  briefingText: {
    marginTop: 16,
    color: c.ink,
    fontFamily: "Lora_500Medium",
    fontSize: responsiveFontSize(15),
    lineHeight: responsiveFontSize(22),
  },
  answers: { marginTop: 24, gap: 10 },
  answer: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "#8D775F",
    borderRadius: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  answerSelected: {
    backgroundColor: "rgba(65,151,98,.22)",
    borderColor: c.success,
    borderWidth: 2,
  },
  letter: {
    width: 24,
    height: 24,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#8D775F",
    alignItems: "center",
    justifyContent: "center",
  },
  letterSelected: { backgroundColor: c.success, borderColor: c.success },
  letterText: {
    color: c.ink,
    fontFamily: "Lora_600SemiBold",
    fontSize: responsiveFontSize(14),
  },
  white: { color: "white" },
  answerText: {
    flex: 1,
    color: c.ink,
    fontFamily: "Lora_600SemiBold",
    fontSize: responsiveFontSize(14),
  },
  feedback: { marginTop: 14, minHeight: 420, padding: 20 },
  feedbackHead: { flexDirection: "row", alignItems: "center", gap: 14 },
  feedbackTitle: {
    color: c.success,
    fontFamily: "Lora_700Bold",
    fontSize: responsiveFontSize(28),
  },
  feedbackText: {
    marginTop: 18,
    color: c.ink,
    fontFamily: "Lora_500Medium",
    fontSize: responsiveFontSize(14),
    lineHeight: responsiveFontSize(21),
  },
  correctAnswer: {
    marginTop: 9,
    color: c.success,
    fontFamily: "Lora_700Bold",
    fontSize: responsiveFontSize(13),
  },
  feedbackImage: {
    width: "100%",
    height: "auto",
    marginTop: 17,
    opacity: 0.92,
    borderRadius: 8,
  },
  result: { marginTop: 13, padding: 18, alignItems: "center" },
  resultEyebrow: {
    color: c.ink,
    fontFamily: "Lora_700Bold",
    fontSize: responsiveFontSize(16),
    letterSpacing: 2,
  },
  resultNumber: {
    marginTop: 8,
    color: c.ink,
    fontFamily: "Lora_700Bold",
    fontSize: responsiveFontSize(48),
    lineHeight: responsiveFontSize(53),
  },
  resultLabel: {
    color: c.ink,
    fontFamily: "Lora_700Bold",
    fontSize: responsiveFontSize(19),
  },
  rule: {
    width: "100%",
    height: StyleSheet.hairlineWidth,
    marginVertical: 14,
    backgroundColor: c.rule,
  },
  gain: {
    color: c.ink,
    fontFamily: "Lora_700Bold",
    fontSize: responsiveFontSize(37),
  },
  scoreChange: {
    width: "100%",
    marginTop: 14,
    padding: 10,
    alignItems: "center",
    borderWidth: 1,
    borderColor: c.rule,
    borderRadius: 5,
    backgroundColor: BrandColors.white,
  },
  changeLabel: {
    color: c.ink,
    fontFamily: "Lora_600SemiBold",
    fontSize: responsiveFontSize(16),
  },
  changeNumber: {
    marginTop: 2,
    color: c.ink,
    fontFamily: "Lora_700Bold",
    fontSize: responsiveFontSize(22),
  },
  great: {
    marginTop: 12,
    color: c.ink,
    fontFamily: "Lora_700Bold",
    fontSize: responsiveFontSize(22),
  },
  comeBack: {
    marginVertical: 7,
    textAlign: "center",
    color: c.ink,
    fontFamily: "Lora_500Medium",
    fontSize: responsiveFontSize(14),
    lineHeight: responsiveFontSize(20),
  },
  locked: {
    marginTop: 14,
    minHeight: 390,
    padding: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  lockIcon: {
    width: 82,
    height: 82,
    borderRadius: 41,
    backgroundColor: c.green,
    alignItems: "center",
    justifyContent: "center",
  },
  lockTitle: {
    marginTop: 20,
    color: c.ink,
    fontFamily: "Lora_700Bold",
    fontSize: responsiveFontSize(28),
  },
  lockCopy: {
    marginVertical: 14,
    textAlign: "center",
    color: c.ink,
    fontFamily: "Lora_500Medium",
    fontSize: responsiveFontSize(16),
    lineHeight: responsiveFontSize(21),
  },
});
