using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using TrekFr.Infrastructure.Booking;

namespace TrekFr.Api.Booking;

public static class BookingEndpoints
{
    public static IEndpointRouteBuilder MapBookingEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/booking/gdf", async (string q, GitesDeFranceService gdf) =>
        {
            if (string.IsNullOrWhiteSpace(q))
                return Results.Redirect("https://www.gites-de-france.com/fr/");
            var url = await gdf.ResolveSearchUrlAsync(q);
            return Results.Redirect(url);
        })
        .WithName("GitesDeFranceRedirect")
        .WithTags("Booking");

        return app;
    }
}
