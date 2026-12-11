
import React, { useEffect, useMemo, useState } from "react";
import "./App.css";
import Certificates from "./Certificates";
import { supabase } from "./supabaseClient";

/* =========================================
   LOCAL STORAGE
========================================= */

function loadData(key, fallback = []) {
  try {
    const saved = localStorage.getItem(key);
    return saved ? JSON.parse(saved) : fallback;
  } catch {
    return fallback;
  }
}

function usePersistentState(key, fallback = []) {
  const [data, setData] = useState(() => loadData(key, fallback));

  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(data));
  }, [key, data]);

  return [data, setData];
}

/* =========================================
   HELPER FUNCTIONS
========================================= */

function generateId() {
  return crypto.randomUUID();
}

function formatDate(date) {
  if (!date) return "Not specified";

  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return "Not specified";

  return parsed.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}

function calculateDuration(startDate, endDate, currentlyWorking) {
  if (!startDate) return "Not specified";

  const start = new Date(`${startDate}T00:00:00`);
  const end = currentlyWorking
    ? new Date()
    : endDate
      ? new Date(`${endDate}T00:00:00`)
      : null;

  if (!end || Number.isNaN(start.getTime()) || end < start) {
    return "Not specified";
  }

  let years = end.getFullYear() - start.getFullYear();
  let months = end.getMonth() - start.getMonth();

  if (end.getDate() < start.getDate()) months--;

  if (months < 0) {
    years--;
    months += 12;
  }

  const result = [];

  if (years > 0) result.push(`${years} ${years === 1 ? "year" : "years"}`);
  if (months > 0) result.push(`${months} ${months === 1 ? "month" : "months"}`);

  return result.length ? result.join(" ") : "Less than 1 month";
}

/* =========================================
   LEGACY ID MAPPING
========================================= */

function getLegacyUUID(tableName, oldId) {
  const mappingKey = `nico-tracker-${tableName}-uuid-map`;
  const idMap = loadData(mappingKey, {});
  const key = String(oldId);

  if (!idMap[key]) {
    idMap[key] = crypto.randomUUID();
    localStorage.setItem(mappingKey, JSON.stringify(idMap));
  }

  return idMap[key];
}

/* =========================================
   ACTIVITIES DATABASE HELPERS
========================================= */

function activityFromDatabase(item) {
  return {
    id: item.id,
    title: item.title,
    category: item.category,
    date: item.activity_date,
    status: item.status,
    description: item.description || ""
  };
}

function activityToDatabase(item) {
  return {
    id: getLegacyUUID("activity", item.id),
    title: item.title,
    category: item.category,
    activity_date: item.date,
    status: item.status,
    description: item.description || ""
  };
}

/* =========================================
   SKILLS DATABASE HELPERS
========================================= */

function skillFromDatabase(item) {
  return {
    id: item.id,
    name: item.name,
    date: item.date_earned
  };
}

function skillToDatabase(item) {
  return {
    id: getLegacyUUID("skill", item.id),
    name: item.name,
    date_earned: item.date || null
  };
}

/* =========================================
   CERTIFICATES DATABASE HELPERS
========================================= */

function certificateFromDatabase(item) {
  return {
    id: item.id,
    name: item.name,
    organization: item.organization,
    issueDate: item.issue_date,
    credentialId: item.credential_id || "",
    description: item.description || ""
  };
}

function certificateToDatabase(item) {
  return {
    id: getLegacyUUID("certificate", item.id),
    name: item.name,
    organization: item.organization,
    issue_date: item.issueDate || null,
    credential_id: item.credentialId || "",
    description: item.description || ""
  };
}

/* =========================================
   WORK EXPERIENCE DATABASE HELPERS
========================================= */

function workFromDatabase(item) {
  return {
    id: item.id,
    company: item.company,
    position: item.position,
    employmentType: item.employment_type,
    location: item.location || "",
    startDate: item.start_date,
    endDate: item.end_date || "",
    currentlyWorking: Boolean(item.currently_working),
    description: item.description || ""
  };
}

function workToDatabase(item) {
  return {
    id: getLegacyUUID("work", item.id),
    company: item.company,
    position: item.position,
    employment_type: item.employmentType,
    location: item.location || "",
    start_date: item.startDate,
    end_date: item.currentlyWorking ? null : item.endDate || null,
    currently_working: Boolean(item.currentlyWorking),
    description: item.description || ""
  };
}

/* =========================================
   MAIN APPLICATION
========================================= */

export default function App() {
  const [activePage, setActivePage] = useState("Dashboard");

  /* =========================================
     APPLICATION DATA
  ========================================= */

  const [activities, setActivities] = usePersistentState(
    "nico-tracker-activities"
  );

  const [workExperience, setWorkExperience] = usePersistentState(
    "nico-tracker-work"
  );

  const [certificates, setCertificates] = usePersistentState(
    "nico-tracker-certificates"
  );

  const [skills, setSkills] = usePersistentState(
    "nico-tracker-skills"
  );

  /* =========================================
     SUPABASE AUTHENTICATION
  ========================================= */

  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [showLoginForm, setShowLoginForm] = useState(false);

  const isAdmin = profile?.role === "admin";
  const isAuthenticated = Boolean(session);
  const loginName = profile?.full_name || "";

  /* =========================================
     PAGE FORM STATES
  ========================================= */

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState("");

  /* =========================================
     SUPABASE SESSION INITIALIZATION
  ========================================= */

  useEffect(() => {
    let active = true;

    async function loadProfile(user) {
      const { data, error } = await supabase
        .from("profiles")
        .select("full_name, role")
        .eq("id", user.id)
        .maybeSingle();

      if (!active) return null;

      if (error) {
        console.error("Profile loading error:", error);
        setProfile(null);
        return null;
      }

      setProfile(data || null);
      return data;
    }

    async function initializeSession() {
      const { data, error } = await supabase.auth.getSession();

      if (!active) return;

      if (error) {
        console.error("Session error:", error);
        setSession(null);
        setProfile(null);
        setAuthLoading(false);
        return;
      }

      const currentSession = data.session;
      setSession(currentSession);

      if (currentSession?.user) {
        await loadProfile(currentSession.user);
      } else {
        setProfile(null);
      }

      if (active) setAuthLoading(false);
    }

    initializeSession();

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;

      setSession(nextSession);

      if (!nextSession) {
        setProfile(null);
        setAuthLoading(false);
        return;
      }

      setAuthLoading(true);

      setTimeout(async () => {
        if (!active) return;
        await loadProfile(nextSession.user);
        if (active) setAuthLoading(false);
      }, 0);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  /* =========================================
     LOAD + MIGRATE SUPABASE DATA
========================================= */

  useEffect(() => {
    if (authLoading || !session?.user) return;

    let cancelled = false;

    async function loadTable(tableName, localData, convertFromDB, convertToDB, setLocalData) {
      const { data, error } = await supabase
        .from(tableName)
        .select("*");

      if (error) throw error;
      if (cancelled) return;

      if (data.length === 0) {
        if (isAdmin && localData.length > 0) {
          const records = localData.map(convertToDB);

          const { error: migrationError } = await supabase
            .from(tableName)
            .upsert(records, {
              onConflict: "id",
              ignoreDuplicates: true
            });

          if (migrationError) throw migrationError;
          if (cancelled) return;

          const { data: refreshedData, error: refreshError } = await supabase
            .from(tableName)
            .select("*");

          if (refreshError) throw refreshError;
          if (cancelled) return;

          setLocalData(refreshedData.map(convertFromDB));
        }

        return;
      }

      setLocalData(data.map(convertFromDB));
    }

    async function loadAllData() {
      try {
        setError("");

        await loadTable(
          "activities",
          activities,
          activityFromDatabase,
          activityToDatabase,
          setActivities
        );

        await loadTable(
          "skills",
          skills,
          skillFromDatabase,
          skillToDatabase,
          setSkills
        );

        await loadTable(
          "certificates",
          certificates,
          certificateFromDatabase,
          certificateToDatabase,
          setCertificates
        );

        await loadTable(
          "work_experiences",
          workExperience,
          workFromDatabase,
          workToDatabase,
          setWorkExperience
        );
      } catch (err) {
        console.error("Supabase data loading error:", err);

        if (!cancelled) {
          setError("Unable to load data from Supabase: " + err.message);
        }
      }
    }

    loadAllData();

    return () => {
      cancelled = true;
    };
  }, [session?.user?.id, authLoading, isAdmin]);

  /* =========================================
     DASHBOARD STATISTICS
  ========================================= */

  const completedActivities = activities.filter(
    (item) => item.status === "Completed"
  ).length;

  const ongoingActivities = activities.filter(
    (item) => item.status === "Ongoing"
  ).length;

  const totalSkills = skills.length;

  const latestActivities = useMemo(() => {
    return [...activities]
      .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
      .slice(0, 5);
  }, [activities]);

  /* =========================================
     FORM RESET
  ========================================= */

  function resetForm() {
    setShowForm(false);
    setEditingId(null);
    setError("");
  }

  /* =========================================
     ACCESS CONTROL
  ========================================= */

  function requireAdmin() {
    if (!isAdmin) {
      alert("Admin access required.");
      return false;
    }

    return true;
  }

  function openPage(page) {
    if (page === "Administration" && !isAdmin) {
      setActivePage("Dashboard");
      return;
    }

    setActivePage(page);
    resetForm();
    setShowAccountMenu(false);
  }

  /* =========================================
     ACTIVITIES: SAVE / EDIT / DELETE
  ========================================= */

  async function saveActivity(event) {
    event.preventDefault();
    if (!requireAdmin()) return;

    const form = event.currentTarget;

    const activityData = {
      title: form.title.value.trim(),
      category: form.category.value.trim(),
      activity_date: form.date.value,
      status: form.status.value,
      description: form.description.value.trim(),
      updated_at: new Date().toISOString()
    };

    try {
      if (editingId) {
        const { data, error } = await supabase
          .from("activities")
          .update(activityData)
          .eq("id", editingId)
          .select()
          .single();

        if (error) throw error;

        setActivities((previous) =>
          previous.map((item) =>
            item.id === editingId ? activityFromDatabase(data) : item
          )
        );
      } else {
        const { data, error } = await supabase
          .from("activities")
          .insert({
            ...activityData,
            id: generateId()
          })
          .select()
          .single();

        if (error) throw error;

        setActivities((previous) => [
          ...previous,
          activityFromDatabase(data)
        ]);
      }

      resetForm();
    } catch (err) {
      console.error("Save activity error:", err);
      setError("Unable to save activity: " + err.message);
    }
  }

  function editActivity(item) {
    if (!requireAdmin()) return;

    setEditingId(item.id);
    setShowForm(true);
  }

  async function deleteActivity(id) {
    if (!requireAdmin()) return;
    if (!window.confirm("Delete this activity?")) return;

    try {
      const { error } = await supabase
        .from("activities")
        .delete()
        .eq("id", id);

      if (error) throw error;

      setActivities((previous) =>
        previous.filter((item) => item.id !== id)
      );
    } catch (err) {
      console.error("Delete activity error:", err);
      setError("Unable to delete activity: " + err.message);
    }
  }

  /* =========================================
     SKILLS: SAVE / DELETE
  ========================================= */

  async function saveSkill(event) {
    event.preventDefault();
    if (!requireAdmin()) return;

    const form = event.currentTarget;

    const skillData = {
      name: form.name.value.trim(),
      date_earned: form.date.value || null
    };

    try {
      const { data, error } = await supabase
        .from("skills")
        .insert({
          ...skillData,
          id: generateId()
        })
        .select()
        .single();

      if (error) throw error;

      setSkills((previous) => [
        ...previous,
        skillFromDatabase(data)
      ]);

      resetForm();
    } catch (err) {
      console.error("Save skill error:", err);
      setError("Unable to save skill: " + err.message);
    }
  }

  async function deleteSkill(id) {
    if (!requireAdmin()) return;
    if (!window.confirm("Delete this skill?")) return;

    try {
      const { error } = await supabase
        .from("skills")
        .delete()
        .eq("id", id);

      if (error) throw error;

      setSkills((previous) =>
        previous.filter((item) => item.id !== id)
      );
    } catch (err) {
      console.error("Delete skill error:", err);
      setError("Unable to delete skill: " + err.message);
    }
  }

  /* =========================================
     CERTIFICATES: SAVE / DELETE
  ========================================= */

  async function saveCertificate(certificate, editingCertificateId) {
    if (!requireAdmin()) return false;

    const certificateData = {
      name: certificate.name,
      organization: certificate.organization,
      issue_date: certificate.issueDate || null,
      credential_id: certificate.credentialId || "",
      description: certificate.description || ""
    };

    try {
      if (editingCertificateId) {
        const { data, error } = await supabase
          .from("certificates")
          .update(certificateData)
          .eq("id", editingCertificateId)
          .select()
          .single();

        if (error) throw error;

        setCertificates((previous) =>
          previous.map((item) =>
            item.id === editingCertificateId
              ? certificateFromDatabase(data)
              : item
          )
        );
      } else {
        const { data, error } = await supabase
          .from("certificates")
          .insert({
            ...certificateData,
            id: generateId()
          })
          .select()
          .single();

        if (error) throw error;

        setCertificates((previous) => [
          ...previous,
          certificateFromDatabase(data)
        ]);
      }

      return true;
    } catch (err) {
      console.error("Save certificate error:", err);
      setError("Unable to save certificate: " + err.message);
      return false;
    }
  }

  async function deleteCertificate(id) {
    if (!requireAdmin()) return false;
    if (!window.confirm("Delete this certificate?")) return false;

    try {
      const { error } = await supabase
        .from("certificates")
        .delete()
        .eq("id", id);

      if (error) throw error;

      setCertificates((previous) =>
        previous.filter((item) => item.id !== id)
      );

      return true;
    } catch (err) {
      console.error("Delete certificate error:", err);
      setError("Unable to delete certificate: " + err.message);
      return false;
    }
  }

  /* =========================================
     WORK EXPERIENCE: SAVE / EDIT / DELETE
  ========================================= */

  async function saveWorkExperience(event) {
    event.preventDefault();
    if (!requireAdmin()) return;

    const form = event.currentTarget;
    const currentlyWorking = form.currentlyWorking.checked;
    const startDate = form.startDate.value;
    const endDate = currentlyWorking ? "" : form.endDate.value;

    if (!startDate) {
      setError("Please select a start date.");
      return;
    }

    if (endDate && endDate < startDate) {
      setError("End date cannot be earlier than start date.");
      return;
    }

    const item = {
      company: form.company.value.trim(),
      position: form.position.value.trim(),
      employmentType: form.employmentType.value,
      location: form.location.value.trim(),
      startDate,
      endDate,
      currentlyWorking,
      description: form.description.value.trim()
    };

    try {
      if (editingId) {
        const { data, error } = await supabase
          .from("work_experiences")
          .update(workToDatabase({ ...item, id: editingId }))
          .eq("id", editingId)
          .select()
          .single();

        if (error) throw error;

        setWorkExperience((previous) =>
          previous.map((entry) =>
            entry.id === editingId ? workFromDatabase(data) : entry
          )
        );
      } else {
        const { data, error } = await supabase
          .from("work_experiences")
          .insert({
            ...workToDatabase({ ...item, id: generateId() }),
            id: generateId()
          })
          .select()
          .single();

        if (error) throw error;

        setWorkExperience((previous) => [
          ...previous,
          workFromDatabase(data)
        ]);
      }

      resetForm();
    } catch (err) {
      console.error("Save work experience error:", err);
      setError("Unable to save work experience: " + err.message);
    }
  }

  function editWorkExperience(item) {
    if (!requireAdmin()) return;

    setEditingId(item.id);
    setShowForm(true);
    setError("");
  }

  async function deleteWorkExperience(id) {
    if (!requireAdmin()) return;
    if (!window.confirm("Delete this work experience?")) return;

    try {
      const { error } = await supabase
        .from("work_experiences")
        .delete()
        .eq("id", id);

      if (error) throw error;

      setWorkExperience((previous) =>
        previous.filter((item) => item.id !== id)
      );
    } catch (err) {
      console.error("Delete work experience error:", err);
      setError("Unable to delete work experience: " + err.message);
    }
  }

  /* =========================================
     SUPABASE LOGIN / LOGOUT
  ========================================= */

  async function handleLogin(event) {
    event.preventDefault();
    if (authBusy) return;

    const email = event.currentTarget.elements.email.value.trim();
    const password = event.currentTarget.elements.password.value;

    setAuthBusy(true);
    setLoginError("");

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      const { data: userProfile, error: profileError } = await supabase
        .from("profiles")
        .select("full_name, role")
        .eq("id", data.user.id)
        .maybeSingle();

      if (profileError) throw profileError;

      if (!userProfile) {
        await supabase.auth.signOut();

        throw new Error(
          "Account profile not found. Please contact the administrator."
        );
      }

      setSession(data.session);
      setProfile(userProfile);
      setShowLoginForm(false);
      setShowAccountMenu(false);
      setLoginEmail("");
      setLoginPassword("");
      setLoginError("");
    } catch (err) {
      console.error("Login error:", err);
      setLoginError(err.message || "Unable to sign in. Please try again.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogout() {
    try {
      setAuthBusy(true);

      const { error } = await supabase.auth.signOut();
      if (error) throw error;

      setSession(null);
      setProfile(null);
      setLoginEmail("");
      setLoginPassword("");
      setLoginError("");
      setShowAccountMenu(false);
      setShowLoginForm(false);
      resetForm();

      if (activePage === "Administration") {
        setActivePage("Dashboard");
      }
    } catch (err) {
      console.error("Logout error:", err);
      alert("Unable to log out. Please try again.");
    } finally {
      setAuthBusy(false);
    }
  }

  /* =========================================
     NAVIGATION
  ========================================= */

  const navigation = [
    "Dashboard",
    "Activities",
    "Skills Earned",
    "Certificates",
    "Work Experience",
    ...(isAdmin ? ["Administration"] : [])
  ];

  const editingActivity = activities.find(
    (item) => item.id === editingId
  );

  const editingWork = workExperience.find(
    (item) => item.id === editingId
  );

  /* =========================================
     AUTH LOADING SCREEN
  ========================================= */

  if (authLoading) {
    return (
      <div className="app-container">
        <main className="main-content">
          <section className="panel">
            <h2>Loading NICO TRACKER...</h2>
            <p>Checking your account session.</p>
          </section>
        </main>
      </div>
    );
  }

  /* =========================================
     MAIN UI
  ========================================= */

  return (
    <div className="app-container">

      {/* SIDEBAR */}

      <aside className="sidebar">
        <div className="brand">
          <h2>NICO TRACKER</h2>
          <span>Personal Development</span>
        </div>

        <nav>
          {navigation.map((page) => (
            <button
              key={page}
              className={activePage === page ? "nav-link active" : "nav-link"}
              onClick={() => openPage(page)}
            >
              {page}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <span>Established 12 December 2026</span>
          <small>By Nicholes Ajang Jau</small>
        </div>
      </aside>

      <main className="main-content">

        {/* TOPBAR */}

        <header className="topbar">
          <div>
            <h1>{activePage}</h1>
            <p>Personal Development Tracker</p>
          </div>

          <div className="topbar-right">
            <span className="today-date">
              {new Date().toLocaleDateString("en-GB")}
            </span>

            <div className="account-area">
              <button
                className="account-button"
                onClick={() => {
                  setShowAccountMenu((current) => !current);
                  setShowLoginForm(false);
                }}
                aria-expanded={showAccountMenu}
              >
                <span className="account-avatar">
                  {isAuthenticated
                    ? (loginName.charAt(0) || "U").toUpperCase()
                    : "G"}
                </span>

                <span>
                  {isAuthenticated ? loginName || "User" : "Guest"}
                </span>

                <span className="account-chevron">⌄</span>
              </button>

              {showAccountMenu && (
                <div className="account-dropdown">
                  {isAuthenticated ? (
                    <>
                      <p className="account-status">
                        Signed in as{" "}
                        <strong>
                          {isAdmin ? "Administrator" : "Viewer"}
                        </strong>
                      </p>

                      <button
                        className="dropdown-action"
                        onClick={handleLogout}
                        disabled={authBusy}
                      >
                        {authBusy ? "Logging Out..." : "Log Out"}
                      </button>
                    </>
                  ) : (
                    <>
                      <p className="account-status">
                        You are viewing this website as a guest.
                      </p>

                      <button
                        className="dropdown-action"
                        onClick={() => {
                          setShowLoginForm(true);
                          setShowAccountMenu(false);
                          setLoginError("");
                        }}
                      >
                        Account Log In
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* LOGIN MODAL */}

        {showLoginForm && (
          <div className="modal-backdrop">
            <section
              className="login-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="login-title"
            >
              <button
                className="modal-close"
                type="button"
                onClick={() => {
                  setShowLoginForm(false);
                  setLoginError("");
                  setLoginPassword("");
                }}
              >
                ×
              </button>

              <h2 id="login-title">Account Login</h2>
              <p>Sign in to access NICO TRACKER.</p>

              <form onSubmit={handleLogin} className="login-form">
                <label htmlFor="login-email">Email Address</label>

                <input
                  id="login-email"
                  name="email"
                  type="email"
                  value={loginEmail}
                  onChange={(event) => setLoginEmail(event.target.value)}
                  placeholder="Enter your email address"
                  autoComplete="username"
                  required
                />

                <label htmlFor="login-password">Password</label>

                <input
                  id="login-password"
                  name="password"
                  type="password"
                  value={loginPassword}
                  onChange={(event) => setLoginPassword(event.target.value)}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  required
                />

                {loginError && (
                  <p className="login-error">{loginError}</p>
                )}

                <button type="submit" disabled={authBusy}>
                  {authBusy ? "Signing In..." : "Log In"}
                </button>
              </form>

              <small>Secure authentication powered by Supabase.</small>
            </section>
          </div>
        )}

        {/* VIEWER / ADMIN NOTICE */}

        <div className={isAdmin ? "access-notice admin-notice" : "access-notice viewer-notice"}>
          <span>
            {isAdmin ? "Administrator access" : "Viewer mode — Read Only"}
          </span>

          <span>
            {isAdmin
              ? "You can manage records."
              : "You can view records but cannot edit them."}
          </span>
        </div>

        {error && (
          <div className="error-message">
            {error}
            <button onClick={() => setError("")}>×</button>
          </div>
        )}

        {/* DASHBOARD */}

        {activePage === "Dashboard" && (
          <>
            <section className="stats-grid">
              <StatCard title="Total Activities" value={activities.length} />
              <StatCard title="Completed" value={completedActivities} />
              <StatCard title="Ongoing" value={ongoingActivities} />
              <StatCard title="Skills Earned" value={totalSkills} />
            </section>

            <section className="panel">
              <h2>Recent Activities</h2>

              <div className="recent-timeline">
                {latestActivities.length === 0 && (
                  <p>No activities recorded yet.</p>
                )}

                {latestActivities.map((item) => (
                  <div className="timeline-item" key={item.id}>
                    <div className="timeline-date">
                      {formatDate(item.date)}
                    </div>

                    <div className="timeline-marker"></div>

                    <div className="timeline-content">
                      <strong>{item.title}</strong>
                      <span>{item.status}</span>
                      <p>{item.category}</p>

                      {item.description && (
                        <small>{item.description}</small>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="panel">
              <h2>Latest Skills Earned</h2>

              <div className="skills-grid">
                {skills.slice(-4).reverse().map((skill) => (
                  <article className="skill-card" key={skill.id}>
                    <h3>{skill.name}</h3>
                    <p>{formatDate(skill.date)}</p>
                  </article>
                ))}

                {skills.length === 0 && (
                  <p>No skills recorded yet.</p>
                )}
              </div>
            </section>
          </>
        )}

        {/* ACTIVITIES */}

        {activePage === "Activities" && (
          <section className="panel">
            <div className="section-heading">
              <h2>Activities</h2>

              {isAdmin && (
                <button
                  onClick={() => {
                    resetForm();
                    setShowForm(true);
                  }}
                >
                  + Add Activity
                </button>
              )}
            </div>

            {isAdmin && showForm && (
              <form className="data-form" onSubmit={saveActivity}>
                <input
                  name="title"
                  placeholder="Activity title"
                  defaultValue={editingActivity?.title || ""}
                  required
                />

                <input
                  name="category"
                  placeholder="Category"
                  defaultValue={editingActivity?.category || ""}
                  required
                />

                <input
                  name="date"
                  type="date"
                  defaultValue={editingActivity?.date || ""}
                  required
                />

                <select
                  name="status"
                  defaultValue={editingActivity?.status || "Completed"}
                >
                  <option>Completed</option>
                  <option>Ongoing</option>
                </select>

                <textarea
                  name="description"
                  placeholder="Description"
                  defaultValue={editingActivity?.description || ""}
                />

                <div className="form-actions">
                  <button type="submit">Save Activity</button>

                  <button
                    type="button"
                    className="secondary-button"
                    onClick={resetForm}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="data-list">
              {activities.map((item) => (
                <article className="data-card" key={item.id}>
                  <div>
                    <h3>{item.title}</h3>
                    <p>
                      {item.category} · {formatDate(item.date)}
                    </p>
                    <span>{item.status}</span>

                    {item.description && <p>{item.description}</p>}
                  </div>

                  {isAdmin && (
                    <div className="card-actions">
                      <button onClick={() => editActivity(item)}>
                        Edit
                      </button>

                      <button
                        className="danger-button"
                        onClick={() => deleteActivity(item.id)}
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </article>
              ))}

              {activities.length === 0 && (
                <p>No activities recorded yet.</p>
              )}
            </div>
          </section>
        )}

        {/* SKILLS EARNED */}

        {activePage === "Skills Earned" && (
          <section className="panel">
            <div className="section-heading">
              <h2>Skills Earned</h2>

              {isAdmin && (
                <button
                  onClick={() => {
                    resetForm();
                    setShowForm(true);
                  }}
                >
                  + Add Skill
                </button>
              )}
            </div>

            {isAdmin && showForm && (
              <form className="data-form" onSubmit={saveSkill}>
                <input
                  name="name"
                  placeholder="Skill name"
                  required
                />

                <label htmlFor="skill-date">Date Earned</label>

                <input
                  id="skill-date"
                  name="date"
                  type="date"
                  required
                />

                <div className="form-actions">
                  <button type="submit">Save Skill</button>

                  <button
                    type="button"
                    className="secondary-button"
                    onClick={resetForm}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="skills-grid">
              {skills.map((skill) => (
                <article className="skill-card" key={skill.id}>
                  <h3>{skill.name}</h3>

                  <small>
                    Date Earned: {formatDate(skill.date)}
                  </small>

                  {isAdmin && (
                    <button
                      className="danger-button"
                      onClick={() => deleteSkill(skill.id)}
                    >
                      Delete
                    </button>
                  )}
                </article>
              ))}

              {skills.length === 0 && (
                <p>No skills recorded yet.</p>
              )}
            </div>
          </section>
        )}

        {/* CERTIFICATES */}

        {activePage === "Certificates" && (
          <Certificates
            certificates={certificates}
            isAdmin={isAdmin}
            onSave={saveCertificate}
            onDelete={deleteCertificate}
          />
        )}

        {/* WORK EXPERIENCE */}

        {activePage === "Work Experience" && (
          <section className="panel">
            <div className="section-heading">
              <h2>Work Experience</h2>

              {isAdmin && (
                <button
                  onClick={() => {
                    resetForm();
                    setShowForm(true);
                  }}
                >
                  + Add Experience
                </button>
              )}
            </div>

            {isAdmin && showForm && (
              <form className="data-form" onSubmit={saveWorkExperience}>
                <input
                  name="company"
                  placeholder="Company name"
                  defaultValue={editingWork?.company || ""}
                  required
                />

                <input
                  name="position"
                  placeholder="Job position"
                  defaultValue={editingWork?.position || ""}
                  required
                />

                <input
                  name="location"
                  placeholder="Location"
                  defaultValue={editingWork?.location || ""}
                />

                <label>Employment Type</label>

                <select
                  name="employmentType"
                  defaultValue={editingWork?.employmentType || "Full-Time"}
                >
                  <option value="Full-Time">Full-Time</option>
                  <option value="Part-Time">Part-Time</option>
                  <option value="Internship">Internship</option>
                </select>

                <label>Start Date</label>

                <input
                  name="startDate"
                  type="date"
                  defaultValue={editingWork?.startDate || ""}
                  required
                />

                <label>End Date</label>

                <input
                  name="endDate"
                  type="date"
                  defaultValue={editingWork?.endDate || ""}
                  disabled={Boolean(editingWork?.currentlyWorking)}
                />

                <label className="checkbox-row">
                  <input
                    name="currentlyWorking"
                    type="checkbox"
                    defaultChecked={Boolean(editingWork?.currentlyWorking)}
                    onChange={(event) => {
                      const endInput = event.currentTarget.form.elements.endDate;

                      endInput.disabled = event.target.checked;

                      if (event.target.checked) {
                        endInput.value = "";
                      }
                    }}
                  />

                  Currently Working
                </label>

                <textarea
                  name="description"
                  placeholder="Responsibilities and achievements"
                  defaultValue={editingWork?.description || ""}
                />

                <div className="form-actions">
                  <button type="submit">Save Experience</button>

                  <button
                    type="button"
                    className="secondary-button"
                    onClick={resetForm}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="data-list">
              {workExperience.map((item) => (
                <article className="data-card" key={item.id}>
                  <div>
                    <h3>{item.position}</h3>
                    <strong>{item.company}</strong>
                    <p>{item.location}</p>

                    <span className="employment-type">
                      {item.employmentType || "Not specified"}
                    </span>

                    <p>
                      {formatDate(item.startDate)} —{" "}
                      {item.currentlyWorking
                        ? "Currently Working"
                        : formatDate(item.endDate)}
                    </p>

                    <p>
                      <strong>Employment Duration:</strong>{" "}
                      {calculateDuration(
                        item.startDate,
                        item.endDate,
                        item.currentlyWorking
                      )}
                    </p>

                    {item.description && <p>{item.description}</p>}
                  </div>

                  {isAdmin && (
                    <div className="card-actions">
                      <button onClick={() => editWorkExperience(item)}>
                        Edit
                      </button>

                      <button
                        className="danger-button"
                        onClick={() => deleteWorkExperience(item.id)}
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </article>
              ))}

              {workExperience.length === 0 && (
                <p>No work experience recorded yet.</p>
              )}
            </div>
          </section>
        )}

        {/* ADMINISTRATION */}

        {activePage === "Administration" && isAdmin && (
          <Administration />
        )}

        {/* GLOBAL FOOTER */}

        <footer className="app-footer">
          <span className="footer-established">
            Established 12 December 2026
          </span>

          <span className="footer-author">
            By Nicholes Ajang Jau
          </span>
        </footer>
      </main>
    </div>
  );
}

/* =========================================
   STAT CARD
========================================= */

function StatCard({ title, value }) {
  return (
    <article className="stat-card">
      <span>{title}</span>
      <strong>{value}</strong>
    </article>
  );
}

/* =========================================
   ADMINISTRATION
========================================= */

function Administration() {
  const [systemStatus, setSystemStatus] = useState(
    () => localStorage.getItem("nico-tracker-system-status") || "Online"
  );

  function updateStatus(nextStatus) {
    localStorage.setItem("nico-tracker-system-status", nextStatus);
    setSystemStatus(nextStatus);
  }

  return (
    <section className="panel administration-panel">
      <div className="section-heading">
        <div>
          <h2>Online / Offline Administration</h2>
          <p>Manage the displayed availability status of this tracker.</p>
        </div>

        <span className={`status-pill ${systemStatus.toLowerCase()}`}>
          <span className="status-dot"></span>
          {systemStatus}
        </span>
      </div>

      <div className="admin-status-card">
        <div>
          <h3>System Availability</h3>
          <p>
            This status is a manual setting saved in this browser.
            It does not monitor hosting, internet connectivity or server uptime.
          </p>
        </div>

        <div className="admin-status-actions">
          <button
            className={
              systemStatus === "Online"
                ? "selected-status online-button"
                : "online-button"
            }
            onClick={() => updateStatus("Online")}
          >
            Set Online
          </button>

          <button
            className={
              systemStatus === "Offline"
                ? "selected-status offline-button"
                : "offline-button"
            }
            onClick={() => updateStatus("Offline")}
          >
            Set Offline
          </button>
        </div>
      </div>

      <div className="established-card">
        <span>Website Established</span>
        <strong>12 December 2026</strong>
        <p>Founded by Nicholes Ajang Jau</p>
      </div>
    </section>
  );
}
