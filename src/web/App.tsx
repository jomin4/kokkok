import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { Layout } from "./components/Layout";
import { GraphPage } from "./pages/GraphPage";
import { HomePage } from "./pages/HomePage";
import { LibraryPage } from "./pages/LibraryPage";
import { SessionPage } from "./pages/SessionPage";
import { StartPage } from "./pages/StartPage";
import { parseRoute, type Route } from "./route";
import { startRedirect } from "./start-gate";

function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

export default function App() {
  const route = useRoute();
  // 폴더를 고른 적이 있는지(서버의 chosen). 서버에 묻지 못하면 null이고 그때는 시작 단계로 보내지 않습니다(#69).
  const [asked, setAsked] = useState(false);
  const chosenRef = useRef<boolean | null>(null);
  // 값이 바뀌면 사이드바가 학습 목록과 자료 수를 다시 불러옵니다.
  const [sidebarKey, setSidebarKey] = useState(0);
  const refreshSidebar = () => setSidebarKey((k) => k + 1);

  useEffect(() => {
    api
      .library()
      .then(
        (library) => {
          chosenRef.current = library.chosen;
        },
        () => {
          chosenRef.current = null;
        },
      )
      .finally(() => setAsked(true));
  }, []);

  // 시작 단계 안에서 폴더를 골라도 쫓아내지 않도록, 고른 값은 ref에 두고 주소가 바뀔 때만 다시 봅니다.
  const redirect = asked ? startRedirect(route.name, chosenRef.current) : null;
  useEffect(() => {
    if (redirect) window.location.hash = redirect;
  }, [redirect]);

  // 답을 받기 전에는 아무것도 그리지 않아 깜빡이지 않게 합니다.
  if (!asked || redirect) return null;

  if (route.name === "start") {
    return (
      <StartPage
        onChosen={() => {
          chosenRef.current = true;
        }}
      />
    );
  }
  if (route.name === "session") {
    return (
      <Layout section="session" sessionId={route.id} refreshKey={sidebarKey}>
        <SessionPage key={route.id} id={route.id} onChange={refreshSidebar} />
      </Layout>
    );
  }
  if (route.name === "graph") {
    return (
      <Layout section="graph" refreshKey={sidebarKey}>
        <GraphPage node={route.node} />
      </Layout>
    );
  }
  if (route.name === "settings") {
    return (
      <Layout section="settings" refreshKey={sidebarKey}>
        <LibraryPage onLibraryChange={refreshSidebar} />
      </Layout>
    );
  }
  return (
    <Layout section="learn" refreshKey={sidebarKey}>
      <HomePage />
    </Layout>
  );
}
