import { useMemo } from "react";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, View } from "react-native";
import { NavigationContainer, DefaultTheme } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useFonts } from "expo-font";
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from "@expo-google-fonts/inter";
import { Archivo_700Bold, Archivo_800ExtraBold, Archivo_900Black } from "@expo-google-fonts/archivo";
import { SessionProvider, useSession } from "./src/session";
import { BrandProvider, useBrand } from "./src/brand";
import { LoginScreen } from "./src/screens/Login";
import { HomeScreen } from "./src/screens/Home";
import { TrainScreen } from "./src/screens/Train";
import { ProgressScreen } from "./src/screens/Progress";
import { ProfileScreen } from "./src/screens/Profile";
import { Icon, type IconName } from "./src/ui";
import { TabBar } from "./src/ui/TabBar";
import { color } from "./src/theme/tokens";

const Tab = createBottomTabNavigator();

const tabs: { name: string; label: string; icon: IconName; component: () => React.JSX.Element }[] = [
  { name: "Inicio", label: "Inicio", icon: "home", component: HomeScreen },
  { name: "Entrenar", label: "Entrenar", icon: "activity", component: TrainScreen },
  { name: "Progreso", label: "Progreso", icon: "trending-up", component: ProgressScreen },
  { name: "Perfil", label: "Perfil", icon: "user", component: ProfileScreen },
];

function Tabs() {
  return (
    <Tab.Navigator
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, animation: "fade" }}
    >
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
  const [loaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Archivo_700Bold, Archivo_800ExtraBold, Archivo_900Black });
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
