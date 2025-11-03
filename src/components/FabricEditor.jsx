import { useEffect, useRef, useState } from 'react';
import { Canvas, IText, Rect, Circle, FabricImage as Image } from 'fabric';
import { Type, Square, Circle as CircleIcon, Trash2, ArrowLeft, Download, Upload } from 'lucide-react';
import { loadPSDToCanvas } from '../utils/agPsdLoader';
import ModeToggle from './ModeToggle';
import CollapsibleSection from './CollapsibleSection';
import './FabricEditor.css';

function FabricEditor({ template, onBack, onExport }) {
  const canvasRef = useRef(null);
  const fabricCanvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const imageUploadRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedTool, setSelectedTool] = useState('select');
  const [selectedObject, setSelectedObject] = useState(null);
  const [objectProperties, setObjectProperties] = useState({});
  const [layers, setLayers] = useState([]);
  const [psdLoaded, setPsdLoaded] = useState(false);
  const [editorMode, setEditorMode] = useState(() => {
    // Load mode from localStorage or default to 'simple'
    return localStorage.getItem('editorMode') || 'simple';
  });

  // Prevent locked objects from moving in multi-selection (for simple mode)
  const preventLockedMovement = (e) => {
    const selection = e.selected || e.target;
    if (!selection) return;

    // Check if it's a multi-selection (activeSelection)
    if (selection.type === 'activeSelection') {
      // Lock the entire selection group in simple mode
      selection.set({
        lockMovementX: true,
        lockMovementY: true,
        lockRotation: true,
        lockScalingX: true,
        lockScalingY: true,
        hasControls: false
      });
    }
  };

  // Define handlers before useEffect
  const handleSelectionChange = (e) => {
    // Prevent locked objects from moving in simple mode
    if (editorMode === 'simple') {
      preventLockedMovement(e);
    }

    const obj = e.selected?.[0];
    if (obj) {
      setSelectedObject(obj);
      setObjectProperties({
        type: obj.type,
        fill: obj.fill,
        stroke: obj.stroke,
        opacity: obj.opacity,
        text: obj.text,
      });
    }
  };

  const handleSelectionClear = () => {
    setSelectedObject(null);
    setObjectProperties({});
  };

  const updateLayersList = (canvas) => {
    const objects = canvas.getObjects();
    const layersList = objects.map((obj, index) => {
      let displayType = obj.type;

      // Determine display type from metadata
      if (obj.psdMetadata) {
        if (obj.psdMetadata.isTextLayer) displayType = 'text';
        else if (obj.psdMetadata.isShape) displayType = 'shape';
        else if (obj.psdMetadata.isReplaceableImage) displayType = 'image';
      }

      return {
        id: index,
        name: obj.name || `Layer ${objects.length - index}`,
        type: displayType,
        object: obj,
        psdMetadata: obj.psdMetadata
      };
    }).reverse(); // Reverse so top layers appear first
    setLayers(layersList);
  };

  const selectLayer = (layerObj) => {
    if (!fabricCanvasRef.current) return;

    // Set the active object on the canvas
    fabricCanvasRef.current.setActiveObject(layerObj);
    fabricCanvasRef.current.renderAll();

    // CRITICAL: Update React state so Edit Layer section appears
    setSelectedObject(layerObj);
    setObjectProperties({
      type: layerObj.type,
      fill: layerObj.fill,
      stroke: layerObj.stroke,
      opacity: layerObj.opacity,
      text: layerObj.text,
    });
  };

  // Persist editor mode to localStorage
  useEffect(() => {
    localStorage.setItem('editorMode', editorMode);
  }, [editorMode]);

  // Apply mode properties to a single object
  const applyModeToObject = (obj, mode) => {
    if (mode === 'simple') {
      // Simple mode: Lock position and scaling, but keep text editable
      obj.set({
        lockMovementX: true,
        lockMovementY: true,
        lockRotation: true,
        lockScalingX: true,
        lockScalingY: true,
        hasControls: false, // Hide corner handles
        hasBorders: true, // Keep selection border visible
        selectable: true, // Allow selection
        evented: true, // Allow events (click, etc.)
        // Keep text editable for text objects
        editable: obj.type === 'i-text' || obj.type === 'textbox'
      });
    } else {
      // Advanced mode: Full control
      obj.set({
        lockMovementX: false,
        lockMovementY: false,
        lockRotation: false,
        lockScalingX: false,
        lockScalingY: false,
        hasControls: true, // Show corner handles
        hasBorders: true,
        selectable: true,
        evented: true,
        editable: obj.type === 'i-text' || obj.type === 'textbox'
      });
    }
  };

  // Apply mode properties to all objects on canvas
  const applyModeToAllObjects = (mode) => {
    if (!fabricCanvasRef.current) return;

    const objects = fabricCanvasRef.current.getObjects();
    objects.forEach(obj => applyModeToObject(obj, mode));
    fabricCanvasRef.current.renderAll();
  };

  // Handle mode toggle
  const handleModeToggle = (newMode) => {
    console.log('Switching to', newMode, 'mode');
    setEditorMode(newMode);

    // Deselect any selected objects when switching modes
    if (fabricCanvasRef.current) {
      fabricCanvasRef.current.discardActiveObject();
      applyModeToAllObjects(newMode);
    }

    setSelectedObject(null);
    setObjectProperties({});
  };

  useEffect(() => {
    if (!canvasRef.current) return;

    // Prevent double initialization - keep existing canvas
    if (fabricCanvasRef.current) {
      console.log('Canvas already initialized, reusing existing canvas');

      // If template changed, reload it on the existing canvas
      if (!psdLoaded) {
        console.log('Loading new template on existing canvas...');
        requestAnimationFrame(() => {
          setTimeout(() => {
            if (fabricCanvasRef.current?.lowerCanvasEl) {
              loadTemplate(fabricCanvasRef.current);
            }
          }, 100);
        });
      }
      return;
    }

    let isMounted = true;
    let canvas = null;

    try {
      console.log('Initializing Fabric canvas...');
      console.log('Canvas element:', canvasRef.current);

      // Initialize Fabric canvas WITHOUT fixed dimensions
      // Let the PSD loader set the correct dimensions
      canvas = new Canvas(canvasRef.current, {
        backgroundColor: '#ffffff',
        renderOnAddRemove: true,
        enableRetinaScaling: true,
      });

      console.log('Fabric canvas created:', canvas);
      console.log('Canvas dimensions:', canvas.getWidth(), 'x', canvas.getHeight());

      fabricCanvasRef.current = canvas;

      // Set up event handlers for object selection
      canvas.on('selection:created', handleSelectionChange);
      canvas.on('selection:updated', handleSelectionChange);
      canvas.on('selection:cleared', handleSelectionClear);

      // Update layers list when objects are added/modified
      canvas.on('object:added', () => updateLayersList(canvas));
      canvas.on('object:removed', () => updateLayersList(canvas));
      canvas.on('object:modified', () => updateLayersList(canvas));

      // Force an initial render
      canvas.renderAll();
      console.log('Initial render complete');

      // Wait for canvas to be fully initialized before loading template
      console.log('Canvas initialized, waiting for DOM to be ready...');

      // Use requestAnimationFrame to wait for next render cycle
      requestAnimationFrame(() => {
        if (!isMounted) {
          console.log('Component unmounted during initialization');
          return;
        }

        setTimeout(() => {
          if (!isMounted || !fabricCanvasRef.current) {
            console.log('Component unmounted, skipping template load');
            return;
          }

          console.log('Loading template now...');
          const currentCanvas = fabricCanvasRef.current;
          console.log('Lower canvas exists:', !!currentCanvas.lowerCanvasEl);
          console.log('Upper canvas exists:', !!currentCanvas.upperCanvasEl);

          // Only load if canvas is ready and still mounted
          if (currentCanvas.lowerCanvasEl && currentCanvas.upperCanvasEl && isMounted) {
            loadTemplate(currentCanvas);
          } else if (isMounted) {
            console.warn('Canvas not ready, waiting another 100ms...');
            setTimeout(() => {
              if (isMounted && fabricCanvasRef.current) {
                loadTemplate(fabricCanvasRef.current);
              }
            }, 100);
          }
        }, 100);
      });

      return () => {
        console.log('Cleanup called - isMounted:', isMounted);
        isMounted = false;

        // Don't dispose canvas - keep it for React StrictMode remounts
        // Only clean up event listeners
        if (canvas) {
          try {
            canvas.off('selection:created', handleSelectionChange);
            canvas.off('selection:updated', handleSelectionChange);
            canvas.off('selection:cleared', handleSelectionClear);
          } catch (e) {
            console.warn('Error cleaning up event listeners:', e);
          }
        }

        // Don't set fabricCanvasRef to null - keep the reference
        // fabricCanvasRef.current = null;
      };
    } catch (err) {
      console.error('Error in useEffect:', err);
      setError('Failed to initialize editor: ' + err.message);
      setLoading(false);
    }
  }, [template, psdLoaded]);

  const loadTemplate = async (canvas) => {
    try {
      setLoading(true);
      setError(null); // Clear any previous errors
      console.log('loadTemplate called for:', template.name);

      // Check if template has a PSD file - load it with layers
      if (template.psdFile) {
        const psdPath = `/PSD-files/${template.psdFile}`;
        console.log('Loading PSD:', psdPath);

        // Clear canvas before loading
        try {
          canvas.clear();
          canvas.backgroundColor = '#ffffff';
        } catch (clearError) {
          console.warn('Could not clear canvas before loading:', clearError.message);
          // Continue anyway - canvas might not be fully initialized yet
        }

        await loadPSDToCanvas(psdPath, canvas);

        // Apply editor mode to all loaded objects
        console.log('Applying', editorMode, 'mode to loaded objects');
        applyModeToAllObjects(editorMode);

        // Update layers list after loading
        updateLayersList(canvas);

        // Force render immediately
        canvas.renderAll();
        canvas.requestRenderAll();

        console.log('PSD load complete, hiding loading screen');
        setPsdLoaded(true);
        setLoading(false);

        // Force another render after state updates
        setTimeout(() => {
          if (canvas && fabricCanvasRef.current === canvas) {
            canvas.renderAll();
            canvas.requestRenderAll();
            console.log('Post-load render complete');
            console.log('Final object count:', canvas.getObjects().length);
          }
        }, 100);

        // Additional render pass after longer delay to ensure visibility
        setTimeout(() => {
          if (canvas && fabricCanvasRef.current === canvas) {
            canvas.renderAll();
            canvas.requestRenderAll();
            console.log('Extended render complete');
          }
        }, 300);

        return;
      }

      // For non-PSD templates, clear canvas first
      canvas.clear();
      canvas.backgroundColor = '#ffffff';

      // Calculate canvas dimensions based on template
      const width = (template.dimensions?.width || 6) * 100;
      const height = (template.dimensions?.height || 4) * 100;

      canvas.setWidth(Math.min(width, 800));
      canvas.setHeight(Math.min(height, 600));

      // Load template preview as background (non-blocking)
      if (template.preview) {
        try {
          const img = await Image.fromURL(template.preview);

          // Scale image to fit canvas
          const scaleX = canvas.width / img.width;
          const scaleY = canvas.height / img.height;

          img.set({
            scaleX: scaleX,
            scaleY: scaleY,
            selectable: false,
            evented: false,
            lockMovementX: true,
            lockMovementY: true,
          });

          // Add image to canvas and move to back
          canvas.add(img);
          canvas.sendObjectToBack(img);
        } catch (imgErr) {
          console.error('Failed to load preview image:', imgErr);
          // Continue without background image
        }
      }

      // Add editable text elements on top
      addEditableElements(canvas);

      setLoading(false);
      canvas.renderAll();
    } catch (err) {
      console.error('Error loading template:', err);
      // Only show error if it's not a React StrictMode double-mount issue
      if (!err.message.includes('Canvas elements not initialized')) {
        setError('Failed to load template: ' + err.message);
      } else {
        console.log('Ignoring canvas initialization error (likely React StrictMode double-mount)');
      }
      setLoading(false);
    }
  };

  const addEditableElements = (canvas) => {
    // Add sample text elements based on template
    if (template.editableElements?.includes('businessName')) {
      const businessText = new IText('Your Business Name', {
        left: 50,
        top: 50,
        fontSize: 32,
        fontWeight: 'bold',
        fill: template.colors?.text || '#000000',
      });
      canvas.add(businessText);
    }

    if (template.editableElements?.includes('headline')) {
      const headlineText = new IText('Your Headline Here', {
        left: 50,
        top: 100,
        fontSize: 24,
        fill: template.colors?.text || '#000000',
      });
      canvas.add(headlineText);
    }

    if (template.editableElements?.includes('bodyText')) {
      const bodyText = new IText('Add your message here...', {
        left: 50,
        top: 150,
        fontSize: 16,
        fill: template.colors?.text || '#000000',
      });
      canvas.add(bodyText);
    }

    canvas.renderAll();
  };

  const handleAddText = () => {
    if (!fabricCanvasRef.current) return;

    const text = new IText('New Text', {
      left: 100,
      top: 100,
      fontSize: 24,
      fill: '#000000',
    });

    // Apply current editor mode properties
    applyModeToObject(text, editorMode);

    fabricCanvasRef.current.add(text);
    fabricCanvasRef.current.setActiveObject(text);
    fabricCanvasRef.current.renderAll();
  };

  const handleAddRectangle = () => {
    if (!fabricCanvasRef.current) return;

    const rect = new Rect({
      left: 100,
      top: 100,
      width: 100,
      height: 100,
      fill: template.colors?.primary || '#4299e1',
    });

    // Apply current editor mode properties
    applyModeToObject(rect, editorMode);

    fabricCanvasRef.current.add(rect);
    fabricCanvasRef.current.setActiveObject(rect);
    fabricCanvasRef.current.renderAll();
  };

  const handleAddCircle = () => {
    if (!fabricCanvasRef.current) return;

    const circle = new Circle({
      left: 100,
      top: 100,
      radius: 50,
      fill: template.colors?.secondary || '#48bb78',
    });

    // Apply current editor mode properties
    applyModeToObject(circle, editorMode);

    fabricCanvasRef.current.add(circle);
    fabricCanvasRef.current.setActiveObject(circle);
    fabricCanvasRef.current.renderAll();
  };

  const handleColorChange = (color) => {
    if (!selectedObject || !fabricCanvasRef.current) return;

    selectedObject.set('fill', color);
    fabricCanvasRef.current.renderAll();
    setObjectProperties({ ...objectProperties, fill: color });
  };

  const handleTextChange = (e) => {
    if (!selectedObject || !fabricCanvasRef.current) return;

    selectedObject.set('text', e.target.value);
    fabricCanvasRef.current.renderAll();
    setObjectProperties({ ...objectProperties, text: e.target.value });
  };

  const handleImageReplace = async (event) => {
    const file = event.target.files[0];
    if (!file || !selectedObject || !fabricCanvasRef.current) return;

    // Check if selected object is an image
    if (selectedObject.type !== 'image') {
      alert('Please select an image to replace');
      return;
    }

    try {
      const reader = new FileReader();
      reader.onload = async (e) => {
        const img = await Image.fromURL(e.target.result);

        // Copy properties from old image
        img.set({
          left: selectedObject.left,
          top: selectedObject.top,
          scaleX: selectedObject.scaleX,
          scaleY: selectedObject.scaleY,
          angle: selectedObject.angle,
        });

        fabricCanvasRef.current.remove(selectedObject);
        fabricCanvasRef.current.add(img);
        fabricCanvasRef.current.setActiveObject(img);
        fabricCanvasRef.current.renderAll();
      };
      reader.readAsDataURL(file);
    } catch (err) {
      console.error('Error replacing image:', err);
      alert('Failed to replace image');
    }
  };

  const handleDelete = () => {
    if (!fabricCanvasRef.current) return;

    const activeObject = fabricCanvasRef.current.getActiveObject();
    if (activeObject) {
      fabricCanvasRef.current.remove(activeObject);
      fabricCanvasRef.current.renderAll();
      setSelectedObject(null);
      setObjectProperties({});
    }
  };

  const handleConvertToText = () => {
    if (!selectedObject || !fabricCanvasRef.current || selectedObject.type !== 'image') return;

    // Check if we have text metadata
    if (!selectedObject.psdMetadata || !selectedObject.psdMetadata.isTextLayer) {
      alert('This layer does not contain text information.');
      return;
    }

    const metadata = selectedObject.psdMetadata;

    // Get default text from PSD metadata
    const defaultText = metadata.originalText || selectedObject.name || 'Edit Text';

    // Prompt user for text content
    const textContent = prompt('Enter text for this layer:', defaultText);
    if (textContent === null) return; // User cancelled

    console.log('Converting to text with metadata:', metadata);

    // Calculate the correct font size
    // The fontSize in metadata is the ORIGINAL PSD size
    // We need to scale it by the canvas scale factor
    const canvasScale = selectedObject.scaleX; // This is the scale from PSD loader
    const fontSize = metadata.fontSize * canvasScale;

    console.log('Font size:', metadata.fontSize, '* scale:', canvasScale, '=', fontSize);

    // Create new text object with EXACT styling from PSD
    const text = new IText(textContent || defaultText, {
      left: selectedObject.left,
      top: selectedObject.top,
      fontSize: fontSize,
      fill: metadata.color || '#000000',
      fontFamily: metadata.fontFamily || 'Arial',
      fontWeight: metadata.fontWeight || 'normal',
      fontStyle: metadata.fontStyle || 'normal',
      textAlign: metadata.textAlign || 'left',
      selectable: true,
      editable: true,
      name: selectedObject.name,
      psdMetadata: metadata, // Preserve metadata
    });

    console.log('Created text object:', {
      text: text.text,
      fontSize: text.fontSize,
      fontFamily: text.fontFamily,
      fill: text.fill,
      fontWeight: text.fontWeight
    });

    // Remove the image and add the text
    fabricCanvasRef.current.remove(selectedObject);
    fabricCanvasRef.current.add(text);
    fabricCanvasRef.current.setActiveObject(text);
    fabricCanvasRef.current.renderAll();
  };

  const handlePSDUpload = async (event) => {
    const file = event.target.files[0];
    if (!file || !fabricCanvasRef.current) return;

    if (!file.name.endsWith('.psd')) {
      alert('Please select a PSD file');
      return;
    }

    try {
      setLoading(true);
      // Clear existing canvas
      fabricCanvasRef.current.clear();

      // Load PSD file
      await loadPSDToCanvas(file, fabricCanvasRef.current);

      setLoading(false);
    } catch (err) {
      console.error('PSD upload error:', err);
      alert('Failed to load PSD file: ' + err.message);
      setLoading(false);
    }
  };

  const handleExport = () => {
    if (!fabricCanvasRef.current) return;

    try {
      const dataURL = fabricCanvasRef.current.toDataURL({
        format: 'png',
        quality: 1,
        multiplier: 2,
      });

      // Trigger download
      const link = document.createElement('a');
      link.download = `${template.name}-edited.png`;
      link.href = dataURL;
      link.click();

      if (onExport) {
        onExport(dataURL);
      }
    } catch (err) {
      console.error('Export error:', err);
      alert('Failed to export design');
    }
  };

  if (error) {
    return (
      <div className="fabric-editor-error">
        <p>{error}</p>
        <button onClick={onBack}>Go Back</button>
      </div>
    );
  }

  return (
    <div className={`fabric-editor-container ${editorMode}-mode`}>
      {loading && (
        <div className="fabric-editor-loading-overlay">
          <p>Loading editor...</p>
        </div>
      )}
      <div className="editor-header">
        <button className="btn-back" onClick={onBack}>
          <ArrowLeft size={18} />
          <span>Back to Templates</span>
        </button>
        <h2>{template.name}</h2>
        <button className="btn-export" onClick={handleExport}>
          <Download size={18} />
          <span>Export PNG</span>
        </button>
      </div>

      <div className="editor-workspace">
        <div className={`toolbar ${editorMode}-mode`}>
          {/* Mode Toggle - Always visible */}
          <ModeToggle mode={editorMode} onModeChange={handleModeToggle} />

          {/* SIMPLE MODE SIDEBAR */}
          {editorMode === 'simple' && (
            <>
              <CollapsibleSection title="Layers" defaultOpen={true}>
                <div className="layers-list">
                  {layers.length === 0 ? (
                    <p style={{ fontSize: '12px', color: '#718096', padding: '8px' }}>No layers yet</p>
                  ) : (
                    layers.map((layer) => (
                      <div
                        key={layer.id}
                        className={`layer-item ${selectedObject === layer.object ? 'active' : ''}`}
                        onClick={() => selectLayer(layer.object)}
                      >
                        <span className="layer-name">{layer.name}</span>
                        <span className="layer-type">{layer.type}</span>
                      </div>
                    ))
                  )}
                </div>
              </CollapsibleSection>
            </>
          )}

          {/* ADVANCED MODE SIDEBAR */}
          {editorMode === 'advanced' && (
            <>
              <h3>File</h3>
              <input
                type="file"
                ref={fileInputRef}
                accept=".psd"
                onChange={handlePSDUpload}
                style={{ display: 'none' }}
              />
              <button
                className="tool-btn"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={18} />
                <span>Upload PSD</span>
              </button>

              <CollapsibleSection title="Layers" defaultOpen={false}>
                <div className="layers-list">
                  {layers.length === 0 ? (
                    <p style={{ fontSize: '12px', color: '#718096', padding: '8px' }}>No layers yet</p>
                  ) : (
                    layers.map((layer) => (
                      <div
                        key={layer.id}
                        className={`layer-item ${selectedObject === layer.object ? 'active' : ''}`}
                        onClick={() => selectLayer(layer.object)}
                      >
                        <span className="layer-name">{layer.name}</span>
                        <span className="layer-type">{layer.type}</span>
                      </div>
                    ))
                  )}
                </div>
              </CollapsibleSection>

              <h3 style={{ marginTop: '24px' }}>Tools</h3>
              <button
                className={`tool-btn ${selectedTool === 'text' ? 'active' : ''}`}
                onClick={() => {
                  setSelectedTool('text');
                  handleAddText();
                }}
              >
                <Type size={18} />
                <span>Add Text</span>
              </button>
              <button
                className={`tool-btn ${selectedTool === 'rectangle' ? 'active' : ''}`}
                onClick={() => {
                  setSelectedTool('rectangle');
                  handleAddRectangle();
                }}
              >
                <Square size={18} />
                <span>Rectangle</span>
              </button>
              <button
                className={`tool-btn ${selectedTool === 'circle' ? 'active' : ''}`}
                onClick={() => {
                  setSelectedTool('circle');
                  handleAddCircle();
                }}
              >
                <CircleIcon size={18} />
                <span>Circle</span>
              </button>
              <button className="tool-btn delete" onClick={handleDelete}>
                <Trash2 size={18} />
                <span>Delete</span>
              </button>
            </>
          )}

          {selectedObject && (
            <CollapsibleSection title="Edit Layer" defaultOpen={true}>
              <div className="properties-panel">
                <p className="property-label">{selectedObject.name || 'Layer'}</p>
                {selectedObject.psdMetadata && (
                  <p style={{ fontSize: '11px', color: '#718096', marginBottom: '12px' }}>
                    {selectedObject.psdMetadata.isTextLayer && '📝 Text Layer'}
                    {selectedObject.psdMetadata.isShape && '⬛ Shape Layer'}
                    {selectedObject.psdMetadata.isReplaceableImage && '🖼️ Image Layer'}
                    {!selectedObject.psdMetadata.isTextLayer && !selectedObject.psdMetadata.isShape && !selectedObject.psdMetadata.isReplaceableImage && '🔷 Layer'}
                  </p>
                )}

                {/* Editable text object (IText or Textbox) */}
                {(selectedObject.type === 'i-text' || selectedObject.type === 'textbox') && (
                  <div className="property-group">
                    <label>Edit Text:</label>
                    <textarea
                      value={objectProperties.text || ''}
                      onChange={handleTextChange}
                      rows={4}
                      placeholder="Enter your text here..."
                      style={{
                        width: '100%',
                        padding: '8px',
                        marginTop: '4px',
                        fontFamily: selectedObject.fontFamily || 'Arial',
                        fontSize: '14px'
                      }}
                    />
                    <p style={{ fontSize: '11px', color: '#718096', marginTop: '4px' }}>
                      Double-click text on canvas to edit directly
                    </p>
                  </div>
                )}

                {/* Image layers with metadata-based controls */}
                {selectedObject.type === 'image' && selectedObject.psdMetadata && (
                  <>
                    {/* Text layer rendered as image - show edit button */}
                    {selectedObject.psdMetadata.isTextLayer && (
                      <div className="property-group">
                        <button
                          className="tool-btn"
                          onClick={handleConvertToText}
                          style={{ marginTop: '8px', background: '#2563eb', color: 'white' }}
                        >
                          <Type size={18} />
                          <span>Make Text Editable</span>
                        </button>
                        <p style={{ fontSize: '11px', color: '#718096', marginTop: '8px' }}>
                          Text: "{selectedObject.psdMetadata.originalText}"
                        </p>
                      </div>
                    )}

                    {/* Replaceable image layer */}
                    {selectedObject.psdMetadata.isReplaceableImage && (
                      <div className="property-group">
                        <input
                          type="file"
                          ref={imageUploadRef}
                          accept="image/*"
                          onChange={handleImageReplace}
                          style={{ display: 'none' }}
                        />
                        <button
                          className="tool-btn"
                          onClick={() => imageUploadRef.current?.click()}
                          style={{ marginTop: '8px' }}
                        >
                          <Upload size={18} />
                          <span>Replace Image</span>
                        </button>
                      </div>
                    )}

                    {/* Shape layer - show color options */}
                    {selectedObject.psdMetadata.isShape && (
                      <div className="property-group">
                        <p style={{ fontSize: '12px', color: '#4a5568', marginBottom: '8px' }}>
                          This is a shape. Colors are part of the original design.
                        </p>
                      </div>
                    )}
                  </>
                )}

                {/* Fallback for image without metadata */}
                {selectedObject.type === 'image' && !selectedObject.psdMetadata && (
                  <div className="property-group">
                    <input
                      type="file"
                      ref={imageUploadRef}
                      accept="image/*"
                      onChange={handleImageReplace}
                      style={{ display: 'none' }}
                    />
                    <button
                      className="tool-btn"
                      onClick={() => imageUploadRef.current?.click()}
                      style={{ marginTop: '8px' }}
                    >
                      <Upload size={18} />
                      <span>Replace Image</span>
                    </button>
                  </div>
                )}

                {(selectedObject.type === 'i-text' || selectedObject.type === 'textbox' || selectedObject.type === 'rect' || selectedObject.type === 'circle') && (
                  <div className="property-group">
                    <label>Color:</label>
                    <div style={{ display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
                      {['#000000', '#FF6B6B', '#4ECDC4', '#45B7D1', '#FFA07A', '#98D8C8', '#F7DC6F', '#BB8FCE'].map(color => (
                        <div
                          key={color}
                          onClick={() => handleColorChange(color)}
                          style={{
                            width: '30px',
                            height: '30px',
                            backgroundColor: color,
                            borderRadius: '4px',
                            cursor: 'pointer',
                            border: objectProperties.fill === color ? '3px solid #2563eb' : '2px solid #ddd'
                          }}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </CollapsibleSection>
          )}
        </div>

        <div className="canvas-container">
          <canvas ref={canvasRef} id="fabric-canvas"></canvas>
        </div>
      </div>
    </div>
  );
}

export default FabricEditor;
