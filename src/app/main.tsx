import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import "./index.css";
import { ApiError } from "./lib/api";
import { useMe } from "./lib/queries";
import { LiveProvider } from "./lib/live";
import { useTheme } from "./lib/theme";
import { TooltipProvider } from "./components/ui/overlay";
import { Spinner } from "./components/ui/misc";
import { Logo } from "./components/Logo";
import { AppShell } from "./components/AppShell";
import { Intro } from "./components/Intro";
import HomePage from "./pages/Home";
import TasksPage from "./pages/Tasks";
import PipelinePage from "./pages/Pipeline";
import ClientsPage from "./pages/Clients";
import CompanyPage from "./pages/Company";
import ProjectsPage from "./pages/Projects";
import ProjectPage from "./pages/Project";
import ContentPage from "./pages/Content";
import AiActivityPage from "./pages/AiActivity";
import SettingsPage from "./pages/Settings";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: true,
      retry: (n, err) => !(err instanceof ApiError && err.status < 500) && n < 2,
    },
  },
});

function Gate({ children }: { children: ReactNode }) {
  const me = useMe();
  useTheme(me.data?.member.prefs.theme);
  if (me.isLoading)
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  if (me.error) {
    const err = me.error as ApiError;
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="max-w-sm text-center">
          <div className="mb-5 flex justify-center">
            <Logo size={40} />
          </div>
          <h1 className="font-display text-[22px] font-semibold">
            {err.code === "not_member" ? "Not a member yet" : "Could not load playbrief HQ"}
            <span className="text-accent-ink">.</span>
          </h1>
          <p className="mt-2 text-[14px] text-muted">
            {err.code === "not_member" ? `${err.message}. Ask Hannes to invite you in Settings.` : err.message}
          </p>
          {err.code === "not_member" ? (
            <a href="/cdn-cgi/access/logout" className="mt-5 inline-block text-[13px] font-medium underline underline-offset-4">
              Sign in with another email
            </a>
          ) : (
            <button onClick={() => location.reload()} className="mt-5 text-[13px] font-medium underline underline-offset-4">
              Try again
            </button>
          )}
        </div>
      </div>
    );
  }
  return <LiveProvider>{children}</LiveProvider>;
}

// Reuse the root across hot reloads in development.
const rootEl = document.getElementById("root")! as HTMLElement & { __root?: ReturnType<typeof createRoot> };
rootEl.__root ??= createRoot(rootEl);
rootEl.__root.render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={350} skipDelayDuration={150}>
        <BrowserRouter>
          <Gate>
            <Routes>
              <Route element={<AppShell />}>
                <Route index element={<HomePage />} />
                <Route path="tasks" element={<TasksPage />} />
                <Route path="pipeline" element={<PipelinePage />} />
                <Route path="clients" element={<ClientsPage />} />
                <Route path="clients/:id" element={<CompanyPage />} />
                <Route path="projects" element={<ProjectsPage />} />
                <Route path="projects/:id" element={<ProjectPage />} />
                <Route path="content" element={<ContentPage />} />
                <Route path="ai" element={<AiActivityPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="settings/:tab" element={<SettingsPage />} />
                <Route path="*" element={<HomePage />} />
              </Route>
            </Routes>
          </Gate>
        </BrowserRouter>
        <Intro />
        <Toaster
          position="bottom-right"
          toastOptions={{
            className: "!rounded-xl !border-line !bg-panel !text-fg !shadow-lg !text-[13px]",
            descriptionClassName: "!text-muted",
          }}
        />
      </TooltipProvider>
    </QueryClientProvider>
  </StrictMode>,
);
