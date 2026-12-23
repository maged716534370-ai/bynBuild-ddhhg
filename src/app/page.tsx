import GameApp from "@/components/GameApp";

// صفحة ثابتة لا تعتمد على قاعدة البيانات، فتُخزَّن كاملة للعب دون إنترنت.
export default function HomePage() {
  return <GameApp />;
}
