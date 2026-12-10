import { useEffect, useState } from "react";
import { Layout } from "./components/Layout";
import { PenMascot } from "./components/PenMascot";
import { parseRoute, type Route } from "./route";

function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

// T3: 화면의 틀만 둡니다. 화면별 내용은 T6에서 pages/에 채웁니다.
function Placeholder({ title }: { title: string }) {
  return (
    <div className="page">
      <p className="page-kicker">{title}</p>
      <div className="empty-state">
        <PenMascot pose="tilt" size={56} />
        <span>준비 중인 화면이에요.</span>
      </div>
    </div>
  );
}

export default function App() {
  const route = useRoute();

  if (route.name === "start") return <Placeholder title="시작" />;
  if (route.name === "session") {
    return (
      <Layout section="session" sessionId={route.id}>
        <Placeholder title="학습 세션" />
      </Layout>
    );
  }
  if (route.name === "graph") {
    return (
      <Layout section="graph">
        <Placeholder title="지식 그래프" />
      </Layout>
    );
  }
  if (route.name === "settings") {
    return (
      <Layout section="settings">
        <Placeholder title="설정" />
      </Layout>
    );
  }
  return (
    <Layout section="learn">
      <Placeholder title="새 학습" />
    </Layout>
  );
}
