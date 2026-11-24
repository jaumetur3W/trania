import { fireEvent, render, screen } from "@testing-library/react-native";
import { RegenerateButton } from "../screens/Train";

describe("Regenerar rutina", () => {
  it("sin rutina activa genera directamente, sin preguntar", () => {
    const go = jest.fn();
    render(<RegenerateButton hasPlan={false} onConfirm={go} />);
    fireEvent.press(screen.getByText("Generar mi rutina"));
    expect(go).toHaveBeenCalledTimes(1);
  });

  it("con rutina activa pide confirmación y explica que los registros no se borran", () => {
    const go = jest.fn();
    render(<RegenerateButton hasPlan onConfirm={go} />);
    fireEvent.press(screen.getByText("Regenerar mi rutina"));
    expect(go).not.toHaveBeenCalled();
    expect(screen.getByText(/Tus registros de entrenamiento no se borran/)).toBeTruthy();
    fireEvent.press(screen.getByText("Cancelar"));
    expect(go).not.toHaveBeenCalled();
    fireEvent.press(screen.getByText("Regenerar mi rutina"));
    fireEvent.press(screen.getByText("Sí, regenerar"));
    expect(go).toHaveBeenCalledTimes(1);
  });
});
