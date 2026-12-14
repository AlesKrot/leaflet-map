import type { Control, ControlOptions, Layer, Polyline, PathOptions } from 'leaflet'

declare module 'leaflet' {
  interface PanelLayerDefinition {
    name?: string
    icon?: string
    layer?: Layer
    active?: boolean
    group?: string
    collapsed?: boolean
    layers?: PanelLayerDefinition[]
  }

  interface PanelLayersOptions extends ControlOptions {
    collapsed?: boolean
    collapsibleGroups?: boolean
    selectorGroup?: boolean
    compact?: boolean
    title?: string
    className?: string
  }

  namespace control {
    function panelLayers(
      baseLayers: PanelLayerDefinition[],
      overlays: PanelLayerDefinition[],
      options?: PanelLayersOptions,
    ): Control
  }

  interface PolylineDecoratorOptions {
    patterns: Array<{
      offset?: number | string
      repeat: number | string
      symbol: unknown
    }>
  }

  function polylineDecorator(paths: Polyline | Polyline[], options: PolylineDecoratorOptions): Layer

  namespace Symbol {
    function arrowHead(options?: {
      pixelSize?: number
      headAngle?: number
      polygon?: boolean
      pathOptions?: PathOptions
    }): unknown
  }
}

export {}
