import { useMemo } from 'react';
import './TemplateSelector.css';
import templatesData from '../templates.json';

function TemplateSelector({ onSelectTemplate }) {
  const templates = useMemo(() => templatesData.filter(t => t.available), []);

  return (
    <div className="template-selector">
      <h2>Choose a Template</h2>
      <p className="subtitle">Select a postcard template to start editing with Fabric.js</p>

      <div className="template-grid">
        {templates.map((template) => (
          <div
            key={template.id}
            className="template-card"
            onClick={() => onSelectTemplate(template)}
          >
            {template.preview ? (
              <img
                src={template.preview}
                alt={template.name}
                className="template-preview"
              />
            ) : (
              <div className="template-placeholder">
                <span>No Preview</span>
              </div>
            )}

            <div className="template-info">
              <h3>{template.name}</h3>
              <p>{template.description}</p>

              {template.largeFileWarning && (
                <span className="warning-badge">Large File</span>
              )}

              <div className="template-features">
                {template.features?.slice(0, 2).map((feature, idx) => (
                  <span key={idx} className="feature-tag">{feature}</span>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default TemplateSelector;
