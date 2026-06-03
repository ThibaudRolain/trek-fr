using System;

namespace TrekFr.Infrastructure.Osm;

public sealed class OverpassException : Exception
{
    public OverpassException(string message) : base(message) { }
    public OverpassException(string message, Exception inner) : base(message, inner) { }
}
