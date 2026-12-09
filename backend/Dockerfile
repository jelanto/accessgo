# AccessGo API container (used by Render). Build context: the backend folder.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY AccessGo.Api/AccessGo.Api.csproj AccessGo.Api/
RUN dotnet restore AccessGo.Api/AccessGo.Api.csproj
COPY AccessGo.Api/ AccessGo.Api/
RUN dotnet publish AccessGo.Api/AccessGo.Api.csproj -c Release -o /app/publish /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app/publish ./
# Chennai GTFS timetable; the API looks for data/chennai_gtfs.zip next to the app.
COPY data/ ./data/
ENV ASPNETCORE_ENVIRONMENT=Production \
    TZ=Asia/Kolkata \
    PORT=8080
EXPOSE 8080
ENTRYPOINT ["dotnet", "AccessGo.Api.dll"]
