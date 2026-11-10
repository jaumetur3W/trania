jest.setTimeout(15000);

// Mocks de módulos nativos para los tests (no hay runtime nativo en jest).
jest.mock("expo-secure-store", () => {
  const mem = new Map();
  return {
    getItemAsync: jest.fn(async (k) => (mem.has(k) ? mem.get(k) : null)),
    setItemAsync: jest.fn(async (k, v) => { mem.set(k, v); }),
    deleteItemAsync: jest.fn(async (k) => { mem.delete(k); }),
  };
});

// Los iconos cargan fuentes nativas (expo-font); en jest basta un componente vacío.
jest.mock("@expo/vector-icons/Feather", () => {
  const Feather = () => null;
  Feather.glyphMap = {};
  return { __esModule: true, default: Feather };
});
// QR nativo (react-native-svg): no se renderiza en jest.
jest.mock("react-native-qrcode-svg", () => ({ __esModule: true, default: () => null }));

// Safe Area Context para tests en jsdom / Node
jest.mock("react-native-safe-area-context", () => {
  const inset = { top: 0, right: 0, bottom: 0, left: 0 };
  return {
    SafeAreaProvider: ({ children }) => children,
    SafeAreaConsumer: ({ children }) => children(inset),
    useSafeAreaInsets: () => inset,
  };
});
