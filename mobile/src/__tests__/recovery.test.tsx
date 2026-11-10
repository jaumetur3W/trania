import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { RecoveryCard, RecoveryModal } from "../screens/RecoveryModal";
import { SessionProvider } from "../session";
import type { ApiClient, RecoveryCheckin } from "../api";

const mockCheckin: RecoveryCheckin = {
  id: "rec-1",
  checkin_on: "2026-11-10",
  sleep_hours: 8,
  sleep_quality: 5,
  soreness: 1,
  stress: 1,
  energy: 5,
  resting_hr: 58,
  score: 95,
  band: "good",
  factors: ["Excelente descanso", "Mínimo dolor muscular"],
  advice: "Condiciones óptimas para entrenar con alta intensidad.",
};

describe("RecoveryCheckin en móvil", () => {
  it("muestra tarjeta para realizar cuestionario cuando aún no se ha hecho", () => {
    const onOpen = jest.fn();
    render(<RecoveryCard checkin={null} onOpenModal={onOpen} />);

    expect(screen.getByText("Recuperación diaria")).toBeTruthy();
    const btn = screen.getByText("Completar cuestionario");
    fireEvent.press(btn);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("muestra puntuación y consejo cuando ya hay registro de hoy", () => {
    const onOpen = jest.fn();
    render(<RecoveryCard checkin={mockCheckin} onOpenModal={onOpen} />);

    expect(screen.getByText("Recuperación de hoy")).toBeTruthy();
    expect(screen.getByText("95")).toBeTruthy();
    expect(screen.getByText("Buena recuperación")).toBeTruthy();
    expect(screen.getByText(/Condiciones óptimas/)).toBeTruthy();

    const updateBtn = screen.getByText("Actualizar cuestionario");
    fireEvent.press(updateBtn);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("permite guardar el cuestionario a través de la API", async () => {
    const mockSave = jest.fn(async () => mockCheckin);
    const fakeClient = {
      saveDailyCheckin: mockSave,
    } as unknown as ApiClient;

    const onSaved = jest.fn();
    const onClose = jest.fn();

    render(
      <SessionProvider client={fakeClient}>
        <RecoveryModal
          visible={true}
          onClose={onClose}
          onSaved={onSaved}
          initial={null}
        />
      </SessionProvider>
    );

    expect(screen.getByText("Cuestionario de recuperación")).toBeTruthy();

    const submitBtn = screen.getByText("Guardar cuestionario");
    await act(async () => {
      fireEvent.press(submitBtn);
    });

    await waitFor(() => {
      expect(mockSave).toHaveBeenCalledTimes(1);
      expect(onSaved).toHaveBeenCalledWith(mockCheckin);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });
});
