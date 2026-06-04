using System;
using System.Collections.Generic;

namespace TrekFr.Core.Domain;

public sealed record TrackStats(
    double DistanceMeters,
    double ElevationGainMeters,
    double ElevationLossMeters,
    TimeSpan EstimatedDuration,
    IReadOnlyList<SurfaceEntry>? Surface = null,
    IReadOnlyList<WayTypeEntry>? WayTypes = null,
    IReadOnlyList<WayTypeSegment>? WayTypeSegments = null);

public sealed record SurfaceEntry(int TypeId, double Amount, double Distance);

public sealed record WayTypeEntry(int TypeId, double Amount, double Distance);

/// <summary>
/// Segment de type de voie ORS : [Start, End] sont des index dans la géométrie de la trace
/// (mêmes points que le GeoJSON), TypeId le code waytype ORS. Permet de colorer le profil
/// altimétrique par type de voie. Détail conservé en plus de l'agrégat <see cref="WayTypeEntry"/>.
/// </summary>
public sealed record WayTypeSegment(int Start, int End, int TypeId);

public sealed record TrackExtras(
    IReadOnlyList<SurfaceEntry>? Surface,
    IReadOnlyList<WayTypeEntry>? WayTypes,
    IReadOnlyList<WayTypeSegment>? WayTypeSegments = null);
