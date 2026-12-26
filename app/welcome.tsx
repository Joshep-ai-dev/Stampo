import { Text, TextInput } from "@/components/app-text";
import { PrimaryButton } from "@/components/primary-button";
import { responsiveFontSize } from "@/constants/responsive-typography";
import { BrandColors } from "@/constants/theme";
import { api } from "@/services/api";
import { loadMemberSession } from "@/store";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { ImageBackground, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function WelcomeScreen() {
  const router = useRouter();
  const [welcomeName, setWelcomeName] = useState("");
  const [email, setEmail] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [code, setCode] = useState("");
  const [authStep, setAuthStep] = useState<"signup" | "email" | "code">(
    "signup",
  );
  const [authError, setAuthError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const authPending = useRef(false);
  const canSubmit =
    !submitting &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) &&
    (authStep !== "signup" || Boolean(welcomeName.trim())) &&
    (authStep !== "code" || /^\d{6}$/.test(code));

  const submitAuth = async (resend = false) => {
    if ((!canSubmit && !resend) || authPending.current) return;
    authPending.current = true;
    setSubmitting(true);
    setAuthError("");
    try {
      const address = email.trim().toLowerCase();
      if (authStep === "email" || resend) {
        await api.requestSignInCode(address);
        setCode("");
        setAuthStep("code");
        return;
      }
      const user =
        authStep === "signup"
          ? await api.signup(welcomeName.trim(), address, referralCode.trim())
          : await api.verifySignInCode(address, code);
      await loadMemberSession(user);
    } catch (error) {
      setAuthError(
        error instanceof Error ? error.message : "Please try again.",
      );
    } finally {
      authPending.current = false;
      setSubmitting(false);
    }
  };

  const changeAuthStep = (step: "signup" | "email") => {
    if (authPending.current) return;
    setAuthError("");
    setCode("");
    setAuthStep(step);
  };

  return (
    <ImageBackground
      source={require("@/assets/images/other/welcome-small-passport.jpg")}
      resizeMode='cover'
      style={styles.welcomeSheet}
    >
      <SafeAreaView style={styles.welcomeSafeArea}>
        <ScrollView
          style={styles.welcomeSheetContent}
          contentContainerStyle={styles.welcomeTextContent}
          keyboardShouldPersistTaps='handled'
          automaticallyAdjustKeyboardInsets
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.welcomeForm}>
            <Text style={styles.welcomeWordmark}>Kroo</Text>
            <Text style={styles.welcomeTagline}>Collect the world.</Text>
            <Text style={styles.welcomeCopy}>
              Track your travels, discover new places{"\n"}
              and collect a lifetime of memories.
            </Text>
            {authStep === "signup" && (
              <View style={styles.welcomeInputWrap}>
                <Ionicons name='person' size={16} color={BrandColors.ink} />
                <TextInput
                  value={welcomeName}
                  onChangeText={setWelcomeName}
                  style={styles.welcomeInput}
                  placeholder='Name'
                  placeholderTextColor={BrandColors.muted}
                  accessibilityLabel='Name'
                  autoCapitalize='words'
                  autoComplete='given-name'
                  maxLength={80}
                  editable={!submitting}
                />
              </View>
            )}
            {authStep === "code" ? (
              <>
                <Text style={styles.welcomeFooter}>
                  If your email can be used to sign in, you?ll receive a
                  six-digit code at {email.trim()}.
                </Text>
                <View style={styles.welcomeInputWrap}>
                  <Ionicons
                    name='key-outline'
                    size={16}
                    color={BrandColors.ink}
                  />
                  <TextInput
                    value={code}
                    onChangeText={(value) => setCode(value.replace(/\D/g, ""))}
                    style={styles.welcomeInput}
                    placeholder='Six-digit code'
                    placeholderTextColor={BrandColors.muted}
                    accessibilityLabel='Six-digit code'
                    keyboardType='number-pad'
                    autoComplete='one-time-code'
                    maxLength={6}
                    editable={!submitting}
                    onSubmitEditing={() => void submitAuth()}
                  />
                </View>
              </>
            ) : (
              <View style={styles.welcomeInputWrap}>
                <Ionicons
                  name='mail-outline'
                  size={16}
                  color={BrandColors.ink}
                />
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  style={styles.welcomeInput}
                  placeholder='Email'
                  placeholderTextColor={BrandColors.muted}
                  accessibilityLabel='Email'
                  keyboardType='email-address'
                  autoComplete='email'
                  autoCapitalize='none'
                  autoCorrect={false}
                  maxLength={255}
                  editable={!submitting}
                  returnKeyType='go'
                  onSubmitEditing={() => void submitAuth()}
                />
              </View>
            )}
            {authStep === "signup" && (
              <View style={styles.welcomeInputWrap}>
                <Ionicons name='gift-outline' size={16} color={BrandColors.ink} />
                <TextInput
                  value={referralCode}
                  onChangeText={setReferralCode}
                  style={styles.welcomeInput}
                  placeholder='Referral code (optional)'
                  placeholderTextColor={BrandColors.muted}
                  accessibilityLabel='Referral code (optional)'
                  autoCapitalize='none'
                  autoCorrect={false}
                  maxLength={200}
                  editable={!submitting}
                />
              </View>
            )}
            {authError ? (
              <Text accessibilityRole='alert' style={styles.welcomeBody}>
                {authError}
              </Text>
            ) : null}
            <PrimaryButton
              style={styles.welcomeButton}
              onPress={() => void submitAuth()}
              disabled={!canSubmit}
              label={
                submitting
                  ? "Please wait"
                  : {
                      signup: "Enter Kroo",
                      email: "Send sign-in code",
                      code: "Sign in",
                    }[authStep]
              }
            />
            {authStep === "signup" ? (
              <>
                <Text style={styles.welcomeFooter}>
                  By continuing, you agree to our{" "}
                  <Text
                    accessibilityRole='link'
                    style={styles.welcomeLink}
                    onPress={() => router.push("/legal/terms")}
                  >
                    Terms of Service
                  </Text>{" "}
                  and acknowledge our{" "}
                  <Text
                    accessibilityRole='link'
                    style={styles.welcomeLink}
                    onPress={() => router.push("/legal/privacy")}
                  >
                    Privacy Policy
                  </Text>
                  .
                </Text>
                <Text style={styles.welcomeFooter}>
                  Already a member?{" "}
                  <Text
                    accessibilityRole='link'
                    style={styles.welcomeLink}
                    onPress={() => changeAuthStep("email")}
                  >
                    Sign in
                  </Text>
                </Text>
              </>
            ) : (
              <View style={styles.welcomeAuthLinks}>
                <Text
                  accessibilityRole='link'
                  style={[styles.welcomeFooter, styles.welcomeLink]}
                  onPress={() =>
                    changeAuthStep(authStep === "code" ? "email" : "signup")
                  }
                >
                  {authStep === "code" ? "Change email" : "Create an account"}
                </Text>
                {authStep === "code" && (
                  <Text
                    accessibilityRole='button'
                    accessibilityState={{ disabled: submitting }}
                    style={[styles.welcomeFooter, styles.welcomeLink]}
                    onPress={() => void submitAuth(true)}
                  >
                    Resend code
                  </Text>
                )}
              </View>
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  welcomeSafeArea: {
    flex: 1,
  },
  welcomeSheet: {
    flex: 1,
    overflow: "hidden",
    backgroundColor: BrandColors.surface,
  },
  welcomeInputWrap: {
    height: 44,
    marginTop: 5,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BrandColors.ink,
    marginHorizontal: 30,
  },
  welcomeInput: {
    flex: 1,
    height: 44,
    paddingHorizontal: 12,
    fontFamily: "Lora_500Medium",
    fontSize: responsiveFontSize(16),
    color: BrandColors.ink,
    textAlignVertical: "center",
    writingDirection: "ltr",
  },
  welcomeButton: {
    height: 44,
    minHeight: 44,
    marginTop: 6,
    borderRadius: 12,
    marginHorizontal: 30,
    backgroundColor: "#0F3027",
  },

  welcomeSheetContent: {
    width: "100%",
  },
  welcomeTextContent: {
    flexGrow: 1,
    paddingVertical: 20,
  },
  welcomeForm: {
    width: "100%",
    marginTop: "auto",
  },
  welcomeFooter: {
    marginTop: 10,
    marginHorizontal: 16,
    color: BrandColors.ink,
    textAlign: "center",
    fontSize: responsiveFontSize(15),
    lineHeight: responsiveFontSize(22),
  },
  welcomeLink: {
    textDecorationLine: "underline",
    fontWeight: "700",
  },
  welcomeAuthLinks: {
    flexDirection: "row",
    justifyContent: "center",
    flexWrap: "wrap",
  },
  welcomeBody: {
    marginTop: 4,
    fontFamily: "Lora_500Medium",
    fontSize: responsiveFontSize(13),
    lineHeight: responsiveFontSize(21),
    color: "#B42318",
    textAlign: "center",
    marginHorizontal: 30,
  },
  welcomeWordmark: {
    textAlign: "center",
    fontFamily: "Lora_700Bold",
    color: "#0F3027",
    textShadowColor: "rgba(255, 241, 214, 0.75)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
    fontSize: responsiveFontSize(64),
    lineHeight: responsiveFontSize(68),
  },
  welcomeTagline: {
    textAlign: "center",
    fontFamily: "Lora_700Bold",
    color: BrandColors.copperDark,
    fontSize: responsiveFontSize(25),
    lineHeight: responsiveFontSize(29),
  },
  welcomeCopy: {
    marginTop: 6,
    marginHorizontal: 12,
    textAlign: "center",
    color: BrandColors.ink,
    fontFamily: "Lora_500Medium",
    fontSize: responsiveFontSize(15),
    lineHeight: responsiveFontSize(20),
  },
});
