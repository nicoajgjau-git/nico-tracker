
import React, { useState } from "react";

/* =========================================
   CERTIFICATES COMPONENT
========================================= */

function formatCertificateDate(date) {
  if (!date) return "Not specified";

  const parsed = new Date(`${date}T00:00:00`);

  if (Number.isNaN(parsed.getTime())) return "Not specified";

  return parsed.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}

export default function Certificates({
  certificates = [],
  isAdmin = false,
  onSave,
  onDelete
}) {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const editingCertificate = certificates.find(
    (certificate) => certificate.id === editingId
  );

  function resetForm() {
    setShowForm(false);
    setEditingId(null);
    setFormError("");
  }

  async function saveCertificate(event) {
    event.preventDefault();

    if (!isAdmin || saving) return;

    const form = event.currentTarget;

    const certificate = {
      name: form.name.value.trim(),
      organization: form.organization.value.trim(),
      issueDate: form.issueDate.value,
      credentialId: form.credentialId.value.trim(),
      description: form.description.value.trim()
    };

    setSaving(true);
    setFormError("");

    try {
      const success = await onSave(certificate, editingId);

      if (success) {
        resetForm();
      } else {
        setFormError("Unable to save certificate. Please check the error message above.");
      }
    } catch (error) {
      console.error("Certificate form error:", error);
      setFormError(error.message || "Unable to save certificate.");
    } finally {
      setSaving(false);
    }
  }

  function editCertificate(certificate) {
    if (!isAdmin) return;

    setEditingId(certificate.id);
    setShowForm(true);
    setFormError("");
  }

  async function deleteCertificate(id) {
    if (!isAdmin) return;

    setFormError("");
    await onDelete(id);
  }

  return (
    <section className="panel certificates-panel">

      {/* HEADER */}

      <div className="section-heading">
        <div>
          <h2>Certificates</h2>
          <p className="section-description">
            Professional certificates and completed training.
          </p>
        </div>

        {isAdmin && (
          <button
            onClick={() => {
              resetForm();
              setShowForm(true);
            }}
          >
            + Add Certificate
          </button>
        )}
      </div>

      {/* CERTIFICATE FORM */}

      {isAdmin && showForm && (
        <form
          className="data-form certificate-form"
          onSubmit={saveCertificate}
        >
          <label htmlFor="certificate-name">
            Certificate Name
          </label>

          <input
            id="certificate-name"
            name="name"
            placeholder="Enter certificate name"
            defaultValue={editingCertificate?.name || ""}
            required
          />

          <label htmlFor="certificate-organization">
            Issuing Organization
          </label>

          <input
            id="certificate-organization"
            name="organization"
            placeholder="Enter issuing organization"
            defaultValue={editingCertificate?.organization || ""}
            required
          />

          <label htmlFor="certificate-issue-date">
            Issue Date
          </label>

          <input
            id="certificate-issue-date"
            name="issueDate"
            type="date"
            defaultValue={editingCertificate?.issueDate || ""}
            required
          />

          <label htmlFor="certificate-credential-id">
            Credential ID
          </label>

          <input
            id="certificate-credential-id"
            name="credentialId"
            placeholder="Enter credential ID"
            defaultValue={editingCertificate?.credentialId || ""}
          />

          <label htmlFor="certificate-description">
            Description <span className="optional-label">(Optional)</span>
          </label>

          <textarea
            id="certificate-description"
            name="description"
            placeholder="Add certificate description"
            defaultValue={editingCertificate?.description || ""}
            rows="4"
          />

          {formError && (
            <p className="login-error">{formError}</p>
          )}

          <div className="form-actions">
            <button type="submit" disabled={saving}>
              {saving
                ? "Saving..."
                : editingId
                  ? "Update Certificate"
                  : "Save Certificate"}
            </button>

            <button
              type="button"
              className="secondary-button"
              onClick={resetForm}
              disabled={saving}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* CERTIFICATE CARDS */}

      <div className="certificates-grid">

        {certificates.map((certificate) => (
          <article
            className="certificate-card certificate-card-landscape"
            key={certificate.id}
          >

            <div
              className="certificate-icon certificate-icon-small"
              aria-hidden="true"
            >
              <span>✓</span>
            </div>

            <div className="certificate-details">

              <h3>{certificate.name}</h3>

              <p className="certificate-organization">
                {certificate.organization}
              </p>

              <div className="certificate-meta">

                <div>
                  <span className="meta-label">
                    Issue Date
                  </span>

                  <strong>
                    {formatCertificateDate(certificate.issueDate)}
                  </strong>
                </div>

                <div>
                  <span className="meta-label">
                    Credential ID
                  </span>

                  <strong>
                    {certificate.credentialId || "Not provided"}
                  </strong>
                </div>

              </div>

              {certificate.description && (
                <p className="certificate-description">
                  {certificate.description}
                </p>
              )}

            </div>

            {isAdmin && (
              <div className="card-actions certificate-actions">

                <button
                  onClick={() => editCertificate(certificate)}
                >
                  Edit
                </button>

                <button
                  className="danger-button"
                  onClick={() => deleteCertificate(certificate.id)}
                >
                  Delete
                </button>

              </div>
            )}

          </article>
        ))}

        {certificates.length === 0 && (
          <div className="empty-state">
            <h3>No Certificates Yet</h3>

            <p>
              {isAdmin
                ? "Select Add Certificate to record your first certificate."
                : "There are currently no certificates to display."}
            </p>
          </div>
        )}

      </div>
    </section>
  );
}
