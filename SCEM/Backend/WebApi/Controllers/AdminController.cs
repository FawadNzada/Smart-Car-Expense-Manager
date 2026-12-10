#pragma warning disable CS1591

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace WebApi.Controllers;

[Authorize(Policy = "NormalUser")]
[Authorize(Policy = "AdminUser")]
[ApiController]
[Route("[controller]")]
public class AdminController : ControllerBase
{
    [HttpPut]
    public IActionResult InitDataBase()
    {
        return StatusCode(
            410,
            "Database initialization has been disabled."
        );
    }
}