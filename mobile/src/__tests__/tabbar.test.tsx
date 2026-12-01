import { fireEvent, render, screen } from "@testing-library/react-native";
import { TabBar } from "../ui/TabBar";

jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, left: 0, right: 0, bottom: 0 }) }));

function setup(index: number) {
  const emit = jest.fn(() => ({ defaultPrevented: false }));
  const navigate = jest.fn();
  const routes = [{ key: "a", name: "A" }, { key: "b", name: "B" }];
  const descriptors: any = {
    a: { options: { tabBarLabel: "Uno", tabBarAccessibilityLabel: "Uno, pestaña" } },
    b: { options: { tabBarLabel: "Dos", tabBarAccessibilityLabel: "Dos, pestaña" } },
  };
  render(<TabBar {...({ state: { index, routes }, descriptors, navigation: { emit, navigate }, insets: {} } as any)} />);
  return { emit, navigate };
}

test("la barra inferior marca la pestaña activa", () => {
  setup(0);
  expect(screen.getByLabelText("Uno, pestaña").props.accessibilityState.selected).toBe(true);
  expect(screen.getByLabelText("Dos, pestaña").props.accessibilityState.selected).toBe(false);
});

test("pulsar otra pestaña navega; pulsar la activa no", () => {
  const { navigate } = setup(0);
  fireEvent.press(screen.getByLabelText("Uno, pestaña"));
  expect(navigate).not.toHaveBeenCalled();
  fireEvent.press(screen.getByLabelText("Dos, pestaña"));
  expect(navigate).toHaveBeenCalledWith("B", undefined);
});
