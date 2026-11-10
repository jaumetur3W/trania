import { useMemo } from "react";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, View } from "react-native";
import { NavigationContainer, DefaultTheme } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFonts } from "expo-font";
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from "@expo-google-fonts/inter";
import { SpaceGrotesk_500Medium, SpaceGrotesk_700Bold } from "@expo-google-fonts/space-grotesk";
import { SessionProvider, useSession } from "./src/session";
import { BrandProvider, useBrand } from "./src/brand";
import { LoginScreen } from "./src/screens/Login";
import { HomeScreen } from "./src/screens/Home";
import { TrainScreen } from "./src/screens/Train";
import { ClassesScreen } from "./src/screens/Classes";
import { SubscriptionsScreen } from "./src/screens/Subscriptions";
import { ProfileScreen } from "./src/screens/Profile";
import { CoachScreen } from "./src/screens/Coach";
import { Icon, type IconName } from "./src/ui";
import { color } from "./src/theme/tokens";
import { fontFamily } from "./src/theme/typography";

const Tab = createBottomTabNavigator();

const tabs: { name: string; label: string; icon: IconName; component: () => React.JSX.Element }[] = [
  { name: "Inicio", label: "Inicio", icon: "home", component: HomeScreen },
  { name: "Entrenar", label: "Entrenar", icon: "activity", component: TrainScreen },
  { name: "Coach", label: "Coach", icon: "cpu", component: CoachScreen },
  { name: "Clases", label: "Clases", icon: "calendar", component: ClassesScreen },
  { name: "Suscripciones", label: "Suscripciones", icon: "credit-card", component: SubscriptionsScreen },
  { name: "Perfil", label: "Perfil", icon: "user", component: ProfileScreen },
];

function Tabs() {
  const insets = useSafeAreaInsets();
  const { colors } = useBrand();
  return (
    <Tab.Navigator screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.muted,
      tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border, height: 60 + insets.bottom, paddingTop: 6 },
      tabBarLabelStyle: { fontFamily: fontFamily.bodyMedium, fontSize: 11 },
    }}>
      {tabs.map((t) => (
        <Tab.Screen key={t.name} name={t.name} component={t.component}
          options={{ tabBarLabel: t.label, tabBarAccessibilityLabel: `${t.label}, pestaña`, tabBarIcon: ({ color: c }) => <Icon name={t.icon} size={22} tint={c} /> }} />
      ))}
    </Tab.Navigator>
  );
}

function Root() {
  const { state } = useSession();
  const { colors } = useBrand();

  const navTheme = useMemo(() => ({
    ...DefaultTheme,
    dark: true,
    colors: {
      ...DefaultTheme.colors,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
      primary: colors.primary,
    },
  }), [colors]);

  if (state.status === "loading") {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center" }}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }
  if (state.status === "out") return <LoginScreen notice={state.notice} />;
  return <NavigationContainer theme={navTheme}><Tabs /></NavigationContainer>;
}

export default function App() {
  const [loaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, SpaceGrotesk_500Medium, SpaceGrotesk_700Bold });
  if (!loaded) return <View style={{ flex: 1, backgroundColor: color.background }} />;
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <SessionProvider>
        <BrandProvider>
          <Root />
        </BrandProvider>
      </SessionProvider>
    </SafeAreaProvider>
  );
}
