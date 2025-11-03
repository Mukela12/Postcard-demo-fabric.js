import { useState } from 'react';
import TemplateSelector from './components/TemplateSelector';
import FabricEditor from './components/FabricEditor';
import './App.css';

function App() {
  const [selectedTemplate, setSelectedTemplate] = useState(null);

  const handleSelectTemplate = (template) => {
    setSelectedTemplate(template);
  };

  const handleBack = () => {
    setSelectedTemplate(null);
  };

  const handleExport = (dataURL) => {
    console.log('Exported design:', dataURL);
  };

  return (
    <div className="app">
      {!selectedTemplate ? (
        <>
          <header className="app-header">
            <h1>Postcard Editor - Fabric.js Demo</h1>
            <p className="subtitle">Test Fabric.js as an alternative to IMG.LY</p>
          </header>
          <TemplateSelector onSelectTemplate={handleSelectTemplate} />
        </>
      ) : (
        <FabricEditor
          template={selectedTemplate}
          onBack={handleBack}
          onExport={handleExport}
        />
      )}
    </div>
  );
}

export default App;
