import PSD from 'psd.js';
import { IText, FabricImage as Image } from 'fabric';

/**
 * Load a PSD file and convert it to Fabric.js layers
 * @param {File|string} psdSource - PSD file object or URL
 * @param {fabric.Canvas} canvas - Fabric canvas instance
 * @returns {Promise<void>}
 */
export async function loadPSDToCanvas(psdSource, canvas) {
  try {
    console.log('loadPSDToCanvas called with:', psdSource);
    let psd;

    // Load PSD from file or URL
    if (psdSource instanceof File) {
      const arrayBuffer = await psdSource.arrayBuffer();
      const uint8Array = new Uint8Array(arrayBuffer);
      psd = new PSD(uint8Array);
    } else if (typeof psdSource === 'string') {
      // Load from URL
      console.log('Fetching PSD from URL:', psdSource);
      const response = await fetch(psdSource);
      const arrayBuffer = await response.arrayBuffer();
      console.log('PSD arrayBuffer size:', arrayBuffer.byteLength);
      const uint8Array = new Uint8Array(arrayBuffer);
      psd = new PSD(uint8Array);
    } else {
      throw new Error('Invalid PSD source');
    }

    // Parse the PSD file
    console.log('Parsing PSD...');
    psd.parse();
    const psdWidth = psd.tree().width;
    const psdHeight = psd.tree().height;
    console.log('PSD parsed. Dimensions:', psdWidth, 'x', psdHeight);

    // Calculate scale to fit a reasonable size (max 1000px width)
    const maxWidth = 1000;
    const maxHeight = 800;
    const scale = Math.min(maxWidth / psdWidth, maxHeight / psdHeight, 1);
    const scaledWidth = Math.round(psdWidth * scale);
    const scaledHeight = Math.round(psdHeight * scale);

    console.log('Scaling PSD by', scale);
    console.log('Canvas will be:', scaledWidth, 'x', scaledHeight);

    // Set canvas to match scaled PSD dimensions
    // Only resize if canvas is fully initialized (lower canvas exists)
    try {
      if (canvas.lowerCanvasEl) {
        canvas.setWidth(scaledWidth);
        canvas.setHeight(scaledHeight);
      } else {
        console.warn('Canvas not fully initialized, using default dimensions');
      }
    } catch (err) {
      console.warn('Could not resize canvas, using default dimensions:', err.message);
    }

    // Set white background - this ensures canvas background is at the absolute back
    canvas.backgroundColor = '#ffffff';

    // Get top-level children and process in correct order
    const topLevelLayers = psd.tree().children();
    console.log('Found', topLevelLayers.length, 'top-level layers');

    // Process layers from LAST to FIRST (bottom layer in PSD should be rendered first on canvas)
    // This ensures the layer order matches Photoshop exactly
    for (let i = topLevelLayers.length - 1; i >= 0; i--) {
      await processLayerRecursive(topLevelLayers[i], canvas, scale);
    }

    canvas.renderAll();
    console.log('PSD loaded successfully');
  } catch (error) {
    console.error('Error loading PSD:', error);
    throw error;
  }
}

/**
 * Recursively process a PSD layer and its children
 * @param {Object} layer - PSD layer object
 * @param {fabric.Canvas} canvas - Fabric canvas instance
 * @param {number} scale - Scale factor to apply to all layers
 */
async function processLayerRecursive(layer, canvas, scale = 1) {
  if (!layer.visible) {
    console.log('Skipping invisible layer:', layer.name);
    return;
  }

  // If this is a group, recursively process its children in reverse order
  if (layer.type === 'group') {
    console.log('Processing group:', layer.name);
    const children = layer.children();

    // Process children from last to first (bottom to top in Photoshop)
    for (let i = children.length - 1; i >= 0; i--) {
      await processLayerRecursive(children[i], canvas, scale);
    }
    return;
  }

  // Process actual content layer (not a group)
  console.log('Processing layer:', layer.name, 'type:', layer.type);

  // Debug: log all available methods/properties
  console.log('Layer methods:', {
    hasTypeTool: typeof layer.typeTool,
    hasGet: typeof layer.get,
    hasText: !!layer.text,
    type: layer.type
  });

  try {
    const layerData = layer.export();

    // Determine layer type using psd.js API
    let layerType = 'unknown';
    let isTextLayer = false;
    let isShapeLayer = false;
    let textData = null;

    // Method 1: Check layer.get('typeTool') - correct psd.js API
    try {
      const typeToolData = layer.get('typeTool');
      console.log('typeTool data for', layer.name, ':', typeToolData);
      if (typeToolData) {
        textData = typeToolData;
        isTextLayer = true;
        layerType = 'text';
        console.log('✓ Detected as TEXT via get(typeTool):', layer.name, textData);
      }
    } catch (err) {
      console.log('get(typeTool) failed for', layer.name, ':', err.message);
    }

    // Method 2: Try layer.typeTool() function if exists
    if (!isTextLayer) {
      try {
        if (typeof layer.typeTool === 'function') {
          textData = layer.typeTool();
          if (textData && (textData.text || textData.textValue)) {
            isTextLayer = true;
            layerType = 'text';
            console.log('✓ Detected as TEXT via typeTool():', layer.name);
          }
        }
      } catch (err) {
        // Not a text layer
      }
    }

    // Method 3: Check the layer header for text type
    if (!isTextLayer) {
      try {
        const layerHeader = layer.header || layer._header;
        if (layerHeader && layerHeader.layerType === 'text') {
          isTextLayer = true;
          layerType = 'text';
          // Try to get text data
          textData = layer.get('text') || {};
          console.log('✓ Detected as TEXT via header:', layer.name);
        }
      } catch (err) {
        // Not a text layer
      }
    }

    // Method 4: Check for shape/vector layers
    if (!isTextLayer) {
      try {
        if (layer.get('vectorMask') || layer.get('vectorMaskData')) {
          layerType = 'shape';
          isShapeLayer = true;
        }
      } catch (err) {
        // Not a shape
      }
    }

    // Method 5: Heuristic - if layer name contains text-like content, assume it's text
    // This catches text layers that psd.js can't properly parse
    if (!isTextLayer && !isShapeLayer) {
      const name = layer.name.toLowerCase();
      // Check if name contains common text indicators
      if (name.includes('@') ||  // email
          name.includes('title') ||
          name.includes('name') ||
          name.includes('text') ||
          name.includes('phone') ||
          name.includes('address') ||
          name.includes('contact') ||
          name.includes('web') ||
          name.includes('info') ||
          name.match(/^\+?\d/) ||  // starts with phone number
          name.length > 20) {  // long name likely contains text content
        isTextLayer = true;
        layerType = 'text';
        // Create basic text metadata from layer name
        textData = {
          text: layer.name,
          sizes: [16],  // default size
          colors: ['#000000'],
          fonts: ['Arial']
        };
        console.log('✓ Detected as TEXT via heuristic:', layer.name);
      }
    }

    console.log('Layer', layer.name, '- Final type:', layerType, '| isText:', isTextLayer);

    // ALWAYS render as image first to preserve exact PSD appearance
    // Store comprehensive metadata for later conversion to editable
    try {
      const png = layer.toPng();
      if (png && png.src) {
        const img = await Image.fromURL(png.src);

        // Build comprehensive metadata
        let psdMetadata = {
          layerType: layerType,
          canEdit: false,
          isEditable: false
        };

        // Extract text metadata if this is a text layer
        if (isTextLayer || textData) {
          try {
            // Extract text content
            const textContent = textData?.text || textData?.textValue || textData?.value || layer.name;

            // Extract font size
            let fontSize = 16;
            if (textData?.sizes?.[0]) fontSize = textData.sizes[0];
            else if (textData?.fontSize) fontSize = textData.fontSize;
            else if (textData?.font?.sizes?.[0]) fontSize = textData.font.sizes[0];

            // Extract color
            let textColor = '#000000';
            if (textData?.colors?.[0]) textColor = textData.colors[0];
            else if (textData?.color) textColor = textData.color;
            else if (textData?.font?.colors?.[0]) textColor = textData.font.colors[0];

            // Extract font family
            let fontFamily = 'Arial';
            if (textData?.fonts?.[0]) fontFamily = textData.fonts[0];
            else if (textData?.fontFamily) fontFamily = textData.fontFamily;
            else if (textData?.font?.name) fontFamily = textData.font.name;

            psdMetadata = {
              ...psdMetadata,
              layerType: 'text',
              canEdit: true,
              isTextLayer: true,
              originalText: textContent,
              color: textColor,
              fontSize: fontSize,
              fontFamily: fontFamily,
              fontWeight: textData?.fontWeights?.[0] || textData?.fontWeight || 'normal',
              fontStyle: textData?.fontStyles?.[0] || textData?.fontStyle || 'normal',
              textAlign: textData?.alignment?.[0] || textData?.align || 'left',
            };
            console.log('✓ Stored TEXT metadata:', layer.name, psdMetadata);
          } catch (e) {
            console.warn('Could not extract text metadata:', e);
          }
        }

        // Mark shapes as editable (color changeable)
        if (layerType === 'shape') {
          psdMetadata.canEdit = true;
          psdMetadata.isShape = true;
        }

        // Mark as replaceable image if not text/shape
        if (layerType === 'unknown' && layer.name.toLowerCase().includes('image')) {
          psdMetadata.canEdit = true;
          psdMetadata.isReplaceableImage = true;
        }

        img.set({
          left: layerData.left * scale,
          top: layerData.top * scale,
          scaleX: scale,
          scaleY: scale,
          selectable: true,
          name: layer.name,
          psdMetadata: psdMetadata,
        });
        canvas.add(img);

        const editType = psdMetadata.isTextLayer ? 'TEXT' : psdMetadata.isShape ? 'SHAPE' : 'IMAGE';
        console.log(`✓ Added ${editType} as image:`, layer.name, '- canEdit:', psdMetadata.canEdit);
      }
    } catch (err) {
      console.warn('Could not process layer:', layer.name, err.message);
    }
  } catch (err) {
    console.warn('Error processing layer:', layer.name, err);
  }
}

/**
 * Get PSD metadata without loading full layers
 * @param {File|string} psdSource - PSD file or URL
 * @returns {Promise<Object>} PSD metadata
 */
export async function getPSDMetadata(psdSource) {
  try {
    let psd;

    if (psdSource instanceof File) {
      const arrayBuffer = await psdSource.arrayBuffer();
      const uint8Array = new Uint8Array(arrayBuffer);
      psd = new PSD(uint8Array);
    } else {
      const response = await fetch(psdSource);
      const arrayBuffer = await response.arrayBuffer();
      const uint8Array = new Uint8Array(arrayBuffer);
      psd = new PSD(uint8Array);
    }

    psd.parse();

    return {
      width: psd.tree().width,
      height: psd.tree().height,
      layers: psd.tree().children().length,
      name: psd.tree().name,
    };
  } catch (error) {
    console.error('Error reading PSD metadata:', error);
    throw error;
  }
}
